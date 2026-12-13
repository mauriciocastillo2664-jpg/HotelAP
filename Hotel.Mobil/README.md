# Hotel.Mobil — huéspedes

Aplicación Angular 20 con Ionic 8 y Capacitor 8. La misma aplicación se ejecuta en navegador y Android; Hotel.Web mantiene el portal de empleados.

## Ejecutar en la computadora

Desde `Hotel.Mobil`, ejecutar `npm ci` la primera vez y después `npm start`. Abrir `http://127.0.0.1:4300`. La API configurada para desarrollo es la publicación local de IIS: `https://localhost/Hotel.Api/api`.

Ingresar con una cuenta vinculada a un cliente, con los permisos propios correspondientes. La cuenta de administrador sin cliente pertenece al portal de empleados. Los tokens permanecen en memoria; recargar la página exige iniciar sesión otra vez.

## Configuración de red

Editar `public/configuracion-api.json`:

- `apiWeb`: `/Hotel.Api/api`, para publicar en el mismo servidor IIS. El navegador utiliza la dirección con la que se abrió el sitio.
- `apiDesarrollo`: dirección de la API para `npm start` en la computadora.
- `apiAndroid`: dirección completa de la API accesible desde el teléfono. Actualmente apunta a `https://192.168.18.216/Hotel.Api/api`, en el Wi-Fi de casa. Para volver al punto de acceso del celular, usar la IP correspondiente; en las pruebas anteriores era `10.149.13.202`.

La configuración se carga antes de Angular. En la web publicada puede actualizarse ese JSON sin recompilar. Para Android es necesario reconstruir y sincronizar los recursos después de cambiarlo. El JSON es público: no colocar contraseñas, claves ni tokens.

## Compilar Android

Ejecutar `npm run android:sync` y `npm run android:open`. Android Studio abre la carpeta `android`; usar JDK 21 para Gradle y el SDK de Android 36. Hay un JDK 21 instalado en `C:\Users\mauri\.jdks\jbr-21.0.11`.

El APK de pruebas se genera con `assembleDebug`, en `android/app/build/outputs/apk/debug/app-debug.apk`. La API utiliza HTTPS. La variante debug incluye el certificado público de nuestra CA de pruebas; este APK se conecta al IIS local sin instalar una CA adicional en el teléfono. Se conserva la validación TLS, del nombre del servidor y del vencimiento. La clave privada no forma parte del APK ni del repositorio. Para una versión de distribución hay que configurar una API HTTPS con certificado válido y firmar la aplicación.

## Publicar la versión web

Ejecutar `npm run build:web` y publicar el contenido de `www/browser` en una aplicación IIS llamada `Hotel.Mobil`. Incluye la configuración para las rutas de Angular. La aplicación IIS `Hotel.Mobil` ya está creada en `D:\Publicados\Hotel.Mobil`, con HTTPS en el sitio compartido. No reemplazar `Hotel.Web` con estos archivos.

## Implementado en esta etapa

- Registro público de clientes con rol Huesped fijo, cliente nuevo vinculado y activación por correo.
- Reenvío público de activación para registros pendientes, con espera de cinco minutos y respuesta genérica.
- Login, renovación de tokens y cierre de sesión.
- Navegación por permisos para huéspedes, sin menús administrativos.
- Perfil y cambio de contraseña; pantallas de recuperación y activación con los endpoints existentes.
- Disponibilidad, creación, consulta, modificación y cancelación de reservaciones; detalle de cuenta y facturas disponibles en la API.
- Consulta de pedidos y seguimiento manual mediante Actualizar.
- Menú de platillos activos y disponibles mediante el nuevo endpoint `GET /api/MenuHuesped`, separado de la administración del menú.
- Carrito de varios platillos y cantidades, entrega en mesa, piscina o habitación, fecha/hora del hotel, instrucciones y descuento. El servidor calcula los importes y valida la estadía.

Hotel.Mobil confirma el carrito mediante `POST /api/PedidoHuesped`. Pedido, líneas, cuenta, historial y auditoría se guardan en una única transacción. La identidad determina el cliente; no se envían precios ni clienteId. La solicitud incluye una clave para que los reintentos recuperen el mismo pedido. Los endpoints anteriores del portal de empleados se conservan.

## Pendiente

- Prueba completa con una cuenta real de huésped y Android físico.
- Para la web HTTPS de pruebas, el navegador debe confiar en la CA local. El APK debug ya incluye su certificado público.
- El usuario ya confirmó registro, recepción del correo y acceso con su cuenta; falta la prueba completa en el APK Android físico.
- Catálogo, filtros y fotografías implementados; verificar las fotografías reales y el contenido definitivo del hotel.
- SignalR y notificaciones, previstos para después de completar las pantallas.

Las pantallas de recuperación y activación utilizan el backend existente. Los correos y sus enlaces dependen de la configuración SMTP y de las direcciones públicas configuradas en el servidor; SMTP está habilitado en IIS con credenciales privadas fuera del repositorio. El enlace de registro apunta a `https://192.168.18.216/Hotel.Mobil/activar-cuenta`.

## Registro de clientes

En `/registro` el cliente completa sus datos. La cuenta queda en `PendienteVerificacion` y todavía no puede iniciar sesión. Recibe un enlace para verificar su correo y elegir la contraseña en `/activar-cuenta`. El usuario y el cliente se crean juntos, con el rol `Huesped`; nunca se vincula automáticamente un expediente existente. Si ya existe uno, se debe recuperar el acceso o contactar a recepción.

La API usa `RegistroClientes:Habilitado` y `RegistroClientes:UrlActivacion`, además del SMTP existente. La URL debe ser HTTPS fuera de Development. Solo en Development se admite HTTP de loopback con `RegistroClientes:PermitirHttpLocal`; la configuración de desarrollo apunta a `http://127.0.0.1:4300/activar-cuenta` para probar desde la computadora. El valor predeterminado del repositorio está deshabilitado. La configuración privada de IIS lo habilita con SMTP y HTTPS; no se crean cuentas cuando el correo no está configurado.

`POST /api/RegistroCliente` no admite roles, permisos, estado, clienteId ni campos adicionales. La contraseña se establece después de verificar el enlace, que es de un solo uso. `POST /api/RegistroCliente/Reenviar` admite únicamente el correo y responde igual exista o no un registro pendiente. No se envían invitaciones de empleados desde ese endpoint.


## Correspondencia con el PDF: siguiente etapa móvil

Se revisó `Segundo Proyecto Programación V.pdf`, especialmente las páginas 4 y 9. El carrito completa la selección de varios platillos, cantidades, fecha/hora deseadas e instrucciones. Los descuentos, impuestos y recargos se calculan en el servidor. Room service y cargo a habitación requieren una estadía activa con check-in; la validación permanece dentro de la transacción.

El carrito y sus preferencias viven solo en memoria y se limpian al cerrar sesión o cambiar de usuario. Una desconexión conserva el contenido mientras la aplicación siga abierta; no se confirman pedidos automáticamente al recuperar internet. Si se pierde la respuesta, se conserva la misma clave de confirmación para reintentar sin duplicar. Después de recargar la página, la persona debe revisar Mis pedidos antes de repetir una compra, porque no se persiste el carrito.

La hora elegida corresponde a Costa Rica (UTC-6). La interfaz envía un instante con offset y el servidor lo normaliza a la hora del hotel antes de guardarlo en los campos DATETIME existentes.

Pendientes del PDF que deben seguirse verificando:

- Páginas 2 y 9: catálogo implementado con fechas, huéspedes, tipo, tarifa y amenidades; continuar verificando el contenido con datos reales del hotel.
- Páginas 3 y 4: envío de correos de reservación y del comprobante correspondiente a facturación; no confundirlos con los correos de activación ya probados.
- Página 9: notificaciones de cambios relevantes y manejo de conectividad en las demás pantallas. SignalR sigue previsto para después de completar los flujos de huéspedes.
- Páginas 6 y 9: recuperación de sesión persistente con almacenamiento seguro nativo. Por ahora los tokens permanecen en memoria, sin guardarse en texto plano.
- Páginas 9 y 10: consolidar contratos compartidos, completar pruebas del APK, manuales y revisión de seguridad y CORS.

El PDF exige consulta de pagos registrados en móvil; no exige integrar una pasarela bancaria. Los cobros y ajustes siguen en los flujos de personal autorizado.

## Catálogo de habitaciones

El catálogo consulta `/api/CatalogoHabitaciones`, sus filtros y el detalle de fotografías. AD consulta SQL con paginación y reutiliza las funciones de disponibilidad y costo del hotel; LN valida fechas, límites y el permiso Habitaciones.Leer. Todas las amenidades seleccionadas deben coincidir. El precio del filtro corresponde al promedio por noche del hospedaje para las fechas y huéspedes elegidos, antes de impuestos y descuentos. La confirmación vuelve a validar disponibilidad y calcula el total en el servidor.

Las seis imágenes de `public/assets/habitaciones/referenciales` son ilustraciones generadas para pruebas, identificadas en la interfaz como imágenes referenciales. Para usar fotografías reales, agregar sus archivos y actualizar HabitacionFotos.Url/Descripcion/EsPrincipal/Orden; usar rutas fuera de `referenciales` para retirar esa etiqueta. El script `ActualizarFotosReferenciales.sql` solo reemplaza las rutas antiguas conocidas de los datos de ejemplo; no cambia fotografías personalizadas.

## Anticipo simulado y recepción

El huésped puede confirmar un anticipo simulado desde el detalle de su reservación pendiente. La pantalla indica que no se cobra dinero real y no solicita tarjetas. Se requiere habilitar explícitamente `PagosSimulados:Habilitado` en el servidor; el valor general es false y Development lo habilita para pruebas. IIS de demostración lo habilita en su configuración privada. Deshabilitarlo oculta la opción y el servidor rechaza el POST.

`POST /api/PagoSimulado/anticipo` recibe únicamente reservacionId, solicitudId y montoEsperado. La API verifica identidad, cliente activo, permiso y propiedad. El monto se vuelve a calcular con el anticipo requerido y los abonos actuales, dentro de la transacción; montoEsperado solo detecta cambios desde que se mostró la confirmación. No se admiten clienteId, métodos, referencias, precios ni datos bancarios enviados por el huésped.

Se reutiliza sp_RegistrarAbono para saldos, historial y confirmación. El método Pago simulado se agrega con `Base de datos/PagosSimuladosAnticipo.sql`, sin asumir su Id. Recepción conserva POST /api/Abono con Pagos.Registrar para abonos reales de demostración, completar el saldo y reversar según permisos. Los abonos simulados se identifican como tales en ambas interfaces. No hay integración bancaria.

La solicitud GUID se conserva en memoria para reintentar una respuesta perdida; el servidor devuelve el mismo abono y nunca repite un pago reversado. La aplicación no confirma pagos automáticamente al recuperar conexión. Tras recargar, revisar abonos y saldo antes de volver a operar. Las pruebas aisladas cubren otros clientes, permisos, modo deshabilitado, manipulación de montos, concurrencia, abonos de recepción, reversos y navegación en 390/1366 px.

## Integración con frontSa

Se conservan el portal de huéspedes y el pago simulado de Funciones-nuevas, junto con las pantallas de empleados, precios en colones, fotografías y correos de frontSa. La recuperación de ambas interfaces utiliza usuario/correo, código de seis dígitos y nueva contraseña. La ruta móvil antigua restablecer-contrasena redirige al formulario nuevo; la activación de cuentas sigue usando su enlace de un solo uso.

El anticipo simulado utiliza el mismo servicio de correo de confirmación incorporado por frontSa. Solo un abono recién registrado solicita ese correo; recuperar una respuesta perdida no lo vuelve a encolar. El registro de abonos y los bloqueos del saldo siguen en la transacción SQL.

Las fotos JPG del hotel también están incluidas en los recursos móviles para funcionar en Android y bajo /Hotel.Mobil/. Se conservan las imágenes referenciales para las bases existentes que todavía apuntan a ellas. Las imágenes subidas a /imagenes/ se resuelven contra la URL de la API, incluyendo el subdirectorio de IIS.

Esta integración de código no aplica automáticamente cambios a HotelBD ni publica IIS. En una instalación existente, respaldar antes de revisar los scripts incrementales de Base de datos; no ejecutar el script completo que crea HotelBD sobre una instalación con datos. Habitaciones por edificio.sql contiene cambios sobre habitaciones de prueba y debe revisarse contra los datos existentes. ActualizarFotosReferenciales.sql corresponde a la etapa anterior y no debe reemplazar las fotos definitivas incorporadas por frontSa.

Al publicar la política CORS combinada, la configuración privada de IIS debe conservar los orígenes necesarios, especialmente https://localhost para Android. Para desarrollo se usan http://127.0.0.1:4300 y http://localhost:4300; la web de empleados utiliza su puerto configurado. Los orígenes son direcciones completas sin rutas, no comodines. Las credenciales SMTP y JWT continúan fuera del repositorio.

## Avisos, calendario y mesas

Aplicar una vez `Base de datos/NotificacionesCalendarioMesas.sql` después de instalar HotelBD. Es incremental e idempotente: crea Mesas, ReservasMesa, Notificaciones, índices, procedimientos y triggers sin borrar registros. Incluye seis mesas de demostración con capacidades de dos a ocho personas. Ajustar el catálogo Mesas a la distribución real del restaurante antes de usarlo fuera de las pruebas.

Las reservas de mesa funcionan de 08:00 a 22:00, hora de Costa Rica, de treinta a ciento ochenta minutos y hasta noventa días antes. El huésped usa su cliente vinculado, nunca un clienteId enviado por el navegador. Confirmadas y atendidas bloquean la mesa durante el intervalo. La cancelación libera la disponibilidad; el huésped solo cancela sus reservas futuras y el personal con Pedidos.Gestionar administra el día y registra asistencia o inasistencia. Los cambios comprueban RowVersion y requieren motivo. Los reintentos de confirmación conservan solicitudId para no duplicar reservas.

La web del personal tiene Calendario bajo Operación y Reservas de mesas bajo Restaurante. El calendario requiere Reservaciones.Leer y Habitaciones.Leer, consulta hasta treinta y un días y treinta habitaciones por página y respeta el intervalo [entrada,salida). Muestra habitaciones bloqueadas y reservas activas, con acceso a su detalle. Los huéspedes acceden a reservar mesas desde el menú del restaurante de la app.

Los avisos se guardan en SQL junto con los cambios de reservas, pagos, pedidos y mesas. El centro permite consultar páginas y marcar avisos propios como leídos; la API verifica permisos actuales. SignalR anuncia únicamente el Id de un aviso al canal del usuario autenticado, y el contenido se obtiene por API. Usa LongPolling con JWT en la cabecera Authorization, sin tokens en URL y sin exigir WebSockets en IIS. El emisor revisa los avisos pendientes cada cinco segundos. Tras desconexión, la consulta recupera el historial aunque el usuario no estuviera conectado cuando ocurrió el cambio. Si se agotan los reintentos de conexión, usar Reconectar o Actualizar avisos. No son notificaciones push del sistema cuando la app está cerrada.

El servidor conserva su configuración privada de SMTP y JWT fuera del repositorio. Al publicar, permitir los orígenes concretos de desarrollo y https://localhost para Android, incluyendo la cabecera X-SignalR-User-Agent. Las notificaciones y las operaciones de mesas no confirman solicitudes automáticamente al recuperar internet.
