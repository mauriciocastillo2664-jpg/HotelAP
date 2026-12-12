package cr.ac.hotelpalmeradorada.huespedes;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.AtomicFile;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Un único registro cifrado; la clave permanece en Android Keystore. */
final class AlmacenSesionCifrada {
    private static final Object BLOQUEO = new Object();
    private static final int VERSION = 1;
    private static final int LONGITUD_IV = 12;
    private static final int MAXIMO_BYTES = 12288;
    private final AtomicFile archivo;
    private final String alias;

    AlmacenSesionCifrada(Context contexto, String nombre) {
        archivo = new AtomicFile(new File(contexto.getNoBackupFilesDir(), nombre + ".bin"));
        alias = contexto.getPackageName() + "." + nombre;
    }

    String leer() throws GeneralSecurityException, IOException {
        synchronized (BLOQUEO) {
            byte[] contenido;
            try {
                contenido = archivo.readFully();
            } catch (FileNotFoundException ausente) {
                return null;
            }
            try {
                if (contenido.length < 1 + LONGITUD_IV + 16 || contenido.length > MAXIMO_BYTES + 64
                        || contenido[0] != VERSION) {
                    throw new GeneralSecurityException("Formato de sesión no válido.");
                }
                KeyStore llaves = abrirLlaves();
                SecretKey clave = (SecretKey) llaves.getKey(alias, null);
                if (clave == null) {
                    throw new GeneralSecurityException("La clave de la sesión ya no está disponible.");
                }
                byte[] iv = Arrays.copyOfRange(contenido, 1, 1 + LONGITUD_IV);
                Cipher cifrador = Cipher.getInstance("AES/GCM/NoPadding");
                cifrador.init(Cipher.DECRYPT_MODE, clave, new GCMParameterSpec(128, iv));
                cifrador.updateAAD(alias.getBytes(StandardCharsets.UTF_8));
                byte[] texto = cifrador.doFinal(contenido, 1 + LONGITUD_IV, contenido.length - 1 - LONGITUD_IV);
                try {
                    return new String(texto, StandardCharsets.UTF_8);
                } finally {
                    Arrays.fill(texto, (byte) 0);
                }
            } catch (GeneralSecurityException invalida) {
                // No se intenta recuperar un registro alterado o cuya clave fue invalidada.
                eliminar();
                throw invalida;
            } finally {
                Arrays.fill(contenido, (byte) 0);
            }
        }
    }

    void guardar(String valor) throws GeneralSecurityException, IOException {
        byte[] texto = valor.getBytes(StandardCharsets.UTF_8);
        try {
            if (texto.length == 0 || texto.length > MAXIMO_BYTES) {
                throw new IllegalArgumentException("Tamaño de sesión no válido.");
            }
            synchronized (BLOQUEO) {
                SecretKey clave = obtenerOCrearClave();
                Cipher cifrador = Cipher.getInstance("AES/GCM/NoPadding");
                // Android genera un IV aleatorio nuevo para cada escritura.
                cifrador.init(Cipher.ENCRYPT_MODE, clave);
                cifrador.updateAAD(alias.getBytes(StandardCharsets.UTF_8));
                byte[] cifrado = cifrador.doFinal(texto);
                byte[] contenido = ByteBuffer.allocate(1 + LONGITUD_IV + cifrado.length)
                        .put((byte) VERSION).put(cifrador.getIV()).put(cifrado).array();
                FileOutputStream salida = null;
                try {
                    salida = archivo.startWrite();
                    salida.write(contenido);
                    archivo.finishWrite(salida);
                    if (!valor.equals(leer())) {
                        throw new IOException("No se pudo confirmar el guardado de la sesión.");
                    }
                } catch (IOException error) {
                    if (salida != null) {
                        archivo.failWrite(salida);
                    }
                    throw error;
                } finally {
                    Arrays.fill(contenido, (byte) 0);
                    Arrays.fill(cifrado, (byte) 0);
                }
            }
        } finally {
            Arrays.fill(texto, (byte) 0);
        }
    }

    void eliminar() throws GeneralSecurityException, IOException {
        synchronized (BLOQUEO) {
            // Destruir la clave inutiliza cualquier copia previa del archivo cifrado.
            abrirLlaves().deleteEntry(alias);
            archivo.delete();
            if (archivo.getBaseFile().exists()) {
                throw new IOException("No se pudo eliminar el registro de sesión.");
            }
        }
    }

    private SecretKey obtenerOCrearClave() throws GeneralSecurityException, IOException {
        KeyStore llaves = abrirLlaves();
        if (llaves.containsAlias(alias)) {
            return (SecretKey) llaves.getKey(alias, null);
        }
        KeyGenerator generador = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generador.init(new KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .setRandomizedEncryptionRequired(true)
                .build());
        return generador.generateKey();
    }

    private KeyStore abrirLlaves() throws GeneralSecurityException, IOException {
        KeyStore llaves = KeyStore.getInstance("AndroidKeyStore");
        llaves.load(null);
        return llaves;
    }
}
