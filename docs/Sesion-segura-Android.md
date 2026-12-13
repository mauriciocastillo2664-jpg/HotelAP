# Sesión segura en Android

Hotel.Mobil recupera la sesión al volver a abrir el APK. La versión para navegador
conserva los tokens únicamente en memoria y requiere ingresar después de recargar.

## Funcionamiento

1. Después del login se guarda únicamente el refresh token, su vencimiento, versión
   del formato y dirección de la API. No se persisten contraseña, access token,
   perfil ni permisos.
2. El plugin local SesionSegura cifra el registro con AES-256-GCM y una clave de
   Android Keystore. Cada escritura usa un IV aleatorio y confirma la lectura del
   archivo atómico antes de informar éxito.
3. El archivo reside en `getNoBackupFilesDir()`, excluido de copias y transferencias
   de datos. La clave no se exporta. Se desactivan los logs del puente nativo.
4. Al iniciar se lee el registro local. Antes de abrir rutas privadas se consulta
   Autenticacion/Renovar; perfil y permisos proceden de la respuesta actual de la API.
5. La rotación guarda el nuevo refresh antes de habilitar la sesión en memoria.
   Las solicitudes concurrentes comparten una renovación.
6. Sin conexión o ante un fallo temporal, la pantalla Recuperar mi sesión permite
   reintentar o usar otra cuenta. No se habilita acceso privado usando datos locales.
7. Si la API rechaza la credencial, se elimina la copia guardada. Si cambia la
   dirección del servidor, no se envía al nuevo destino el refresh anterior.
8. Al salir se borra el archivo y se destruye su clave antes de intentar la
   revocación en el servidor. Si había una rotación pendiente, se revoca su resultado.
   Las respuestas tardías de otra sesión no restauran la cuenta anterior.

Si el cifrado no está disponible al guardar, se informa que el acceso durará sólo
hasta cerrar la app; no se cambia a localStorage, sessionStorage o preferencias
planas. Si tampoco se puede borrar un registro, se informa al usuario.

## Límites

- Para recuperar y utilizar la sesión se necesita conexión con la API.
- La revocación remota no puede completarse sin red, aunque se borre la copia local.
- Si la API rotó un refresh pero se perdió su respuesta, el cliente puede necesitar
  ingresar de nuevo. Se mantiene la política del backend contra reutilización.
- Este almacén está implementado para Android. No se añade persistencia a iOS.
- El APK debug incluye únicamente el certificado público de HotelAP CA pruebas,
  en sus recursos de debug. No requiere instalar esa CA en el sistema Android.
  Conserva HTTPS y la comprobación de identidad y vigencia del servidor. La clave
  privada permanece en el servidor y esta confianza adicional no se añade al release.

## Comprobaciones reproducibles

En Hotel.Mobil: `npm ci`, `npm run test:sesion`, `npm run build:web`.
Para generar el APK: `npm run android:sync`; en android ejecutar
`gradlew.bat :app:assembleDebug :app:assembleDebugAndroidTest` con Java 21 y Android SDK.

Las pruebas TypeScript cubren recuperación, rotación, vencimiento, rechazo, cambios
de servidor, falta de conexión, carreras al cerrar/cambiar cuenta y fallos de
almacenamiento. Se ejecutan con Node y esbuild; no requieren cuentas reales.

Para instrumentación usar exclusivamente un emulador desechable. Instalar los APK
debug de app y androidTest, desactivar su red y ejecutar AndroidJUnitRunner para
`cr.ac.hotelpalmeradorada.huespedes.AlmacenSesionCifradaTest`. Las pruebas comprueban
integridad del cifrado, IV nuevos, clave no exportable, borrado, archivos excesivos,
puente Capacitor y recuperación/cierre sin red desde la interfaz. Se omiten en
dispositivos físicos para proteger las sesiones del usuario.

La integración adicional se validó con API y SQL temporales: login real, rotación
al recuperar, pérdida de conexión, reintento y logout. El puente de ese ensayo de
navegador es un doble de pruebas; el cifrado real se valida en el emulador Android.
La prueba física en el teléfono sigue pendiente.

La prueba opcional `apiLocalValidaHttpsDesdeAndroid`, habilitada mediante el
argumento `verificarApiLocal=true`, consulta el catálogo público de identificaciones
por HTTPS con la configuración SSL predeterminada de la app. Requiere el emulador
con red y la API local accesible; debe ejecutarse separada del ensayo sin conexión.
No utiliza cuentas ni contraseñas. Permite comprobar el certificado desde Android.

## Referencias

- [Plugins locales de Capacitor 8](https://capacitorjs.com/docs/v8/android/custom-code)
- [Android Keystore](https://developer.android.com/privacy-and-security/keystore)
- [Exclusión de copias de seguridad](https://developer.android.com/identity/data/autobackup)
- [AtomicFile](https://developer.android.com/reference/android/util/AtomicFile)

- [Certificados de desarrollo específicos de Android](https://developer.android.com/privacy-and-security/security-config)


## Rechazo de acceso y bloqueo por intentos fallidos

Un rechazo 401 del endpoint de login se muestra como un problema de acceso, conservando el mensaje de la API y una indicación para revisar con recepción si hubo bloqueo. No se presenta como una sesión vencida. Los 401 de las operaciones privadas siguen indicando que la sesión terminó cuando corresponde.

El bloqueo por intentos fallidos permanece activo en el servidor. Llegar al máximo configurado bloquea la cuenta y revoca sus sesiones; escribir luego la contraseña correcta no la desbloquea. Un administrador debe revisar la cuenta en Administración → Usuarios y cambiarla a Activo. El procedimiento existente reinicia los intentos y registra la operación en auditoría. No se necesita cambiar la contraseña para desbloquearla.

La recuperación por correo no desbloquea cuentas bloqueadas en la implementación actual: primero debe revisarlas el administrador. La app no informa si una cuenta existe a partir del identificador ingresado.

Se agregaron pruebas de mensaje de login, errores de conexión y límites, y del recorrido iniciar sesión → salir → intento rechazado → nuevo inicio correcto. Las 22 pruebas de sesión pasan. El desbloqueo puntual de soporte se registra en auditoría sin incluir contraseña ni documentos.


También se comprobó en navegador el envío del formulario tres veces mientras la primera solicitud estaba pendiente: salió una sola solicitud de login y, después de su rechazo, se pudo iniciar sesión correctamente. No se encontró un reintento automático del login en este recorrido. Esta prueba no determina el origen de los cinco fallos registrados anteriormente en la cuenta reportada.
