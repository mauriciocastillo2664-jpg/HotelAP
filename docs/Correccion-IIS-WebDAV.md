# Guardado de huéspedes bloqueado por IIS

La aplicación publicada respondía 405 al enviar PUT a HuespedReservacion. La página de error de IIS identificó WebDAVModule como responsable. La solicitud se detenía antes de entrar al controlador de la API; por eso no aparecía una excepción de guardado en sus registros.

Hotel.API/web.config elimina WebDAVModule y el controlador WebDAV únicamente dentro de la aplicación, conserva AspNetCoreModuleV2 con todos los verbos y mantiene la configuración de alojamiento de la API. La configuración se incluye y se transforma al publicar desde Visual Studio o dotnet publish. No requiere cambios de base de datos, de las webs o del APK.

En la instalación existente se respaldó y reemplazó solamente D:/Publicados/Hotel.Api/web.config por el archivo generado al publicar. Se comprobó que appsettings.Production.json permaneciera intacto. Si un proceso de despliegue conserva siempre el web.config anterior, actualizarlo también al aplicar esta corrección.

## Comprobación

Antes: un PUT sin sesión a la ruta de acompañantes respondía 405 con HTML de IIS.

Después: PUT sin sesión a /api/HuespedReservacion/reservacion/0/acompanantes, /api/Perfil y /api/Reservacion responde 401 desde la API, igual que GET /api/Perfil. Estas comprobaciones usan cuerpos vacíos y no modifican datos. Un 401 en estas pruebas es el resultado esperado: confirma que la solicitud llega a la API y sigue requiriendo autenticación.

Con una sesión de cliente, guardar huéspedes sigue usando las validaciones de documentos, cantidad de acompañantes y versión de la reserva. No se deshabilitan sus controles de acceso ni las comprobaciones de concurrencia.
