package cr.ac.hotelpalmeradorada.huespedes;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "SesionSegura")
public class SesionSeguraPlugin extends Plugin {
    private AlmacenSesionCifrada almacen;

    @Override
    public void load() {
        almacen = new AlmacenSesionCifrada(getContext(), "sesion-segura-v1");
    }

    @PluginMethod
    public void leer(PluginCall llamada) {
        try {
            String valor = almacen.leer();
            JSObject respuesta = new JSObject();
            respuesta.put("valor", valor == null ? org.json.JSONObject.NULL : valor);
            llamada.resolve(respuesta);
        } catch (Exception error) {
            llamada.reject("No se pudo leer la sesión segura.", "SESION_LECTURA");
        }
    }

    @PluginMethod
    public void guardar(PluginCall llamada) {
        String valor = llamada.getString("valor");
        if (valor == null || valor.length() > 12288) {
            llamada.reject("El registro de sesión no es válido.", "SESION_FORMATO");
            return;
        }
        try {
            almacen.guardar(valor);
            llamada.resolve();
        } catch (Exception error) {
            llamada.reject("No se pudo guardar la sesión segura.", "SESION_ESCRITURA");
        }
    }

    @PluginMethod
    public void eliminar(PluginCall llamada) {
        try {
            almacen.eliminar();
            llamada.resolve();
        } catch (Exception error) {
            llamada.reject("No se pudo eliminar la sesión segura.", "SESION_BORRADO");
        }
    }
}
