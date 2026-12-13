package cr.ac.hotelpalmeradorada.huespedes;

import android.content.Context;
import androidx.test.core.app.ActivityScenario;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import java.time.Instant;
import org.json.JSONObject;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.util.Arrays;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class AlmacenSesionCifradaTest {
    private Context contexto;
    private AlmacenSesionCifrada almacen;
    private File archivo;
    private static final String NOMBRE = "sesion-instrumentacion-prueba";

    @Before
    public void preparar() throws Exception {
        org.junit.Assume.assumeTrue("Estas pruebas utilizan exclusivamente un emulador de pruebas.",
                android.os.Build.HARDWARE.equals("ranchu") || android.os.Build.HARDWARE.equals("goldfish"));
        contexto = InstrumentationRegistry.getInstrumentation().getTargetContext();
        almacen = new AlmacenSesionCifrada(contexto, NOMBRE);
        archivo = new File(contexto.getNoBackupFilesDir(), NOMBRE + ".bin");
        almacen.eliminar();
    }

    @After
    public void limpiar() throws Exception {
        if (almacen != null) {
            almacen.eliminar();
        }
    }

    @Test
    public void restauraDesdeUnaNuevaInstanciaSinTextoPlano() throws Exception {
        String valor = "credencial-ficticia-solo-para-prueba-de-cifrado";
        almacen.guardar(valor);
        assertEquals(valor, new AlmacenSesionCifrada(contexto, NOMBRE).leer());
        byte[] disco = Files.readAllBytes(archivo.toPath());
        assertFalse(new String(disco, StandardCharsets.ISO_8859_1).contains(valor));
        assertTrue(archivo.getCanonicalPath().startsWith(contexto.getNoBackupFilesDir().getCanonicalPath() + File.separator));
        KeyStore llaves = KeyStore.getInstance("AndroidKeyStore");
        llaves.load(null);
        assertNull(llaves.getKey(contexto.getPackageName() + "." + NOMBRE, null).getEncoded());
    }

    @Test
    public void cadaEscrituraUsaUnIvNuevo() throws Exception {
        almacen.guardar("mismo-texto-de-prueba");
        byte[] primera = Files.readAllBytes(archivo.toPath());
        almacen.guardar("mismo-texto-de-prueba");
        byte[] segunda = Files.readAllBytes(archivo.toPath());
        assertFalse(Arrays.equals(primera, segunda));
        assertEquals("mismo-texto-de-prueba", almacen.leer());
    }

    @Test
    public void rechazaUnArchivoAlteradoYEliminaSuClave() throws Exception {
        almacen.guardar("prueba-de-integridad");
        byte[] disco = Files.readAllBytes(archivo.toPath());
        disco[disco.length - 1] ^= 1;
        Files.write(archivo.toPath(), disco);
        assertThrows(GeneralSecurityException.class, () -> almacen.leer());
        assertNull(almacen.leer());
        KeyStore llaves = KeyStore.getInstance("AndroidKeyStore");
        llaves.load(null);
        assertFalse(llaves.containsAlias(contexto.getPackageName() + "." + NOMBRE));
    }

    @Test
    public void cerrarInutilizaTambienUnaCopiaAnterior() throws Exception {
        almacen.guardar("sesion-a-cerrar");
        byte[] copia = Files.readAllBytes(archivo.toPath());
        almacen.eliminar();
        assertFalse(archivo.exists());
        Files.write(archivo.toPath(), copia);
        assertThrows(GeneralSecurityException.class, () -> almacen.leer());
        assertNull(almacen.leer());
    }

    @Test
    public void rechazaRegistrosExcesivosSinReemplazarElAnterior() throws Exception {
        almacen.guardar("sesion-anterior");
        assertThrows(IllegalArgumentException.class, () -> almacen.guardar("x".repeat(13000)));
        assertEquals("sesion-anterior", almacen.leer());
    }

    @Test
    public void elPuenteNativoEstaRegistradoYPuedeGuardarLeerYBorrar() throws Exception {
        AlmacenSesionCifrada registroApp = new AlmacenSesionCifrada(contexto, "sesion-segura-v1");
        registroApp.eliminar();
        try (ActivityScenario<MainActivity> pantalla = ActivityScenario.launch(MainActivity.class)) {
            esperarJavascript(pantalla, "Boolean(document.querySelector('app-root ion-app'))", "true");
            pantalla.onActivity(actividad -> assertNotNull(actividad.getBridge().getPlugin("SesionSegura")));
            evaluar(pantalla, "window.__pruebaSesion='pendiente'; Capacitor.nativePromise('SesionSegura','guardar',{valor:'registro-ficticio-de-puente'}).then(()=>Capacitor.nativePromise('SesionSegura','leer',{})).then(r=>{if(r.valor!=='registro-ficticio-de-puente')throw Error('lectura');return Capacitor.nativePromise('SesionSegura','eliminar',{});}).then(()=>window.__pruebaSesion='correcto').catch(()=>window.__pruebaSesion='fallo');");
            esperarJavascript(pantalla, "window.__pruebaSesion", "\"correcto\"");
            assertNull(registroApp.leer());
        } finally {
            registroApp.eliminar();
        }
    }

    // Ejecutar esta prueba con el emulador sin red: no utiliza cuentas ni la base real.
    @Test
    public void inicioSinRedPermiteReintentarYCerrarLaSesionGuardada() throws Exception {
        AlmacenSesionCifrada registroApp = new AlmacenSesionCifrada(contexto, "sesion-segura-v1");
        registroApp.eliminar();
        String api;
        try (java.io.InputStream entrada = contexto.getAssets().open("public/configuracion-api.json")) {
            api = new JSONObject(new String(entrada.readAllBytes(), StandardCharsets.UTF_8)).getString("apiAndroid");
        }
        JSONObject datos = new JSONObject();
        datos.put("version", 1);
        datos.put("api", api);
        datos.put("refreshToken", "ficticio-no-es-un-token-valido-de-servidor-00000000");
        datos.put("refreshTokenExpiraUtc", Instant.now().plusSeconds(3600).toString());
        registroApp.guardar(datos.toString());
        try (ActivityScenario<MainActivity> pantalla = ActivityScenario.launch(MainActivity.class)) {
            esperarJavascript(pantalla, "document.body.textContent.includes('Recuperar mi sesión')", "true");
            assertNotNull(registroApp.leer());
            evaluar(pantalla, "Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Usar otra cuenta').click()");
            esperarJavascript(pantalla, "document.body.textContent.includes('Ingresá a tu cuenta')", "true");
            assertNull(registroApp.leer());
        } finally {
            registroApp.eliminar();
        }
        try (ActivityScenario<MainActivity> pantalla = ActivityScenario.launch(MainActivity.class)) {
            esperarJavascript(pantalla, "document.body.textContent.includes('Ingresá a tu cuenta')", "true");
            assertEquals("false", evaluar(pantalla, "document.body.textContent.includes('Recuperar mi sesión')"));
        }
    }

    // Prueba de red opcional, separada de las pruebas que se ejecutan sin conexión.
    @Test
    public void apiLocalValidaHttpsDesdeAndroid() throws Exception {
        org.junit.Assume.assumeTrue("Requiere la API local disponible.",
                "true".equals(InstrumentationRegistry.getArguments().getString("verificarApiLocal")));
        String api;
        try (java.io.InputStream entrada = contexto.getAssets().open("public/configuracion-api.json")) {
            api = new JSONObject(new String(entrada.readAllBytes(), StandardCharsets.UTF_8)).getString("apiAndroid");
        }
        javax.net.ssl.HttpsURLConnection conexion = (javax.net.ssl.HttpsURLConnection)
                new java.net.URL(api + "/RegistroCliente/TiposIdentificacion").openConnection();
        conexion.setConnectTimeout(8000);
        conexion.setReadTimeout(8000);
        try {
            assertEquals(200, conexion.getResponseCode());
            assertTrue(conexion.getContentType().contains("application/json"));
            try (java.io.InputStream entrada = conexion.getInputStream()) {
                JSONObject respuesta = new JSONObject(new String(entrada.readAllBytes(), StandardCharsets.UTF_8));
                assertTrue(respuesta.getBoolean("success"));
            }
        } finally {
            conexion.disconnect();
        }
        try (ActivityScenario<MainActivity> pantalla = ActivityScenario.launch(MainActivity.class)) {
            esperarJavascript(pantalla, "Boolean(document.querySelector('app-root ion-app'))", "true");
            String url = JSONObject.quote(api + "/RegistroCliente/TiposIdentificacion");
            evaluar(pantalla, "window.__pruebaApi='pendiente';fetch(" + url
                    + ").then(r=>r.json()).then(r=>window.__pruebaApi=r.success?'correcto':'fallo').catch(()=>window.__pruebaApi='fallo');");
            esperarJavascript(pantalla, "window.__pruebaApi", "\"correcto\"");
        }
    }

    private String evaluar(ActivityScenario<MainActivity> pantalla, String codigo) throws Exception {
        CountDownLatch lista = new CountDownLatch(1);
        AtomicReference<String> resultado = new AtomicReference<>();
        pantalla.onActivity(actividad -> actividad.getBridge().getWebView().evaluateJavascript(codigo, valor -> {
            resultado.set(valor);
            lista.countDown();
        }));
        assertTrue("WebView no respondió.", lista.await(5, TimeUnit.SECONDS));
        return resultado.get();
    }

    private void esperarJavascript(ActivityScenario<MainActivity> pantalla, String codigo, String esperado) throws Exception {
        long limite = System.currentTimeMillis() + 25000;
        while (System.currentTimeMillis() < limite) {
            if (esperado.equals(evaluar(pantalla, codigo))) {
                return;
            }
            Thread.sleep(100);
        }
        fail("No se obtuvo el estado esperado en la app Android.");
    }

}
