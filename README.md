# Hotel Palmera Dorada

Trabajamos en la rama `Funciones-nuevas`. El portal de empleados está en `Hotel.Web`, la app de huéspedes en `Hotel.Mobil` y la API .NET en `Hotel.API`, con SQL Server y la base `HotelBD`.

## Qué ya comprobamos

En IIS se verificaron la búsqueda por nombre y apellido, el descuento `BIENVENIDA`, el cálculo del plan todo incluido y la cotización de dos habitaciones desde recepción. El descuento de ₡10 000 se aplicó una sola vez al total del hospedaje. Las doce cotizaciones válidas medidas en Brave terminaron en menos de un segundo, contando la espera de la interfaz. La prueba llegó hasta la cotización y dejó intactas las reservas.

Después del recorrido, se corrigieron los espacios externos del cupón en móvil y las rutas de fotos del formulario de recepción. Ambas webs compilaron para producción. Pasaron 290 pruebas de la web de empleados y 8 pruebas del recorrido móvil. La publicación de esas dos correcciones y su comprobación en Brave siguen pendientes.

## Qué falta antes de la entrega

- [ ] **Publicación y Android.** Publicar las dos correcciones en IIS y verificar que ` BIENVENIDA ` cotice en móvil y que la web de empleados cargue las fotos. Generar el APK actualizado, instalarlo sobre el anterior y comprobar inicio de sesión y conexión HTTPS en el celular.
- [ ] **Reserva de varias habitaciones.** Crear una reserva de prueba desde recepción y confirmar que todas las habitaciones quedan bajo el mismo código y cuenta. Revisar capacidad, disponibilidad, acompañantes, anticipo, cambios de fechas, salida y factura. Hoy la selección distribuye la misma cantidad de adultos y niños en cada habitación.
- [ ] **Estadía completa con ambos roles.** Probar registro y activación, perfil, reserva de varias noches, acompañantes, anticipo, check-in, restaurante, saldo, check-out y factura. Repetir con y sin todo incluido y comparar los importes entre la app y recepción.
- [ ] **Pedidos y operación del personal.** Comprobar que se pueden agregar, quitar y cambiar cantidades en pedidos pendientes o confirmados sin factura, que cocina bloquea la edición al iniciar la preparación y que los cargos a habitación solo se cobran en la cuenta de la reserva. Verificar el acceso móvil de restaurante y limpieza con sus permisos reales.
- [ ] **Permisos y concurrencia.** Probar que un huésped solo accede a sus datos, que recepción y cocina ven las acciones de su rol, y que dos solicitudes simultáneas no confirman la misma habitación. Comprobar que reintentar un pago no genera otro abono.
- [ ] **SQL y revisión final del PDF.** Los procedimientos de reservas se actualizaron en la base `HotelBD` que usa IIS y el script verificó el respaldo. Falta ejecutar el flujo completo contra SQL y validar la migración incremental de EF Core y la instalación con una base vacía. Después, comparar el proyecto completo con el PDF y preparar los manuales, diagramas y la entrega.

Los pagos son una simulación académica. Usá cuentas y tarjetas inventadas en las pruebas. Los datos de tarjeta se quedan en el formulario y la API recibe únicamente los datos del pago. El túnel queda para después de validar los flujos esenciales.
