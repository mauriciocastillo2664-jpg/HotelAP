package cr.ac.hotelpalmeradorada.huespedes;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle estadoGuardado) {
        registerPlugin(SesionSeguraPlugin.class);
        super.onCreate(estadoGuardado);
    }
}
