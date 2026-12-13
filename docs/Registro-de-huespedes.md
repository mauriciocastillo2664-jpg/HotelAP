# Registro de huéspedes y verificación en recepción

En el detalle de cada reserva, Hotel.Mobil y Hotel.Web muestran al titular y un formulario con los acompañantes: adultos reservados menos el titular y los niños registrados. El titular procede del expediente del cliente y no puede sustituirse desde este formulario.

Cada adulto requiere nombre, tipo y número de identificación. En menores el documento es opcional; si se indica debe completarse el tipo y el número. La lista debe coincidir exactamente con las cantidades reservadas y no admite documentos repetidos, incluido el del titular.

El huésped edita sus reservas pendientes o confirmadas. El personal requiere Reservaciones.Modificar o Estadias.CheckIn. Una reserva ya iniciada, completada, cancelada o vencida es de consulta. Las estadías que ya estaban iniciadas antes de esta actualización siguen pudiendo finalizarse; no se inventan sus acompañantes.

En Registrar entrada, recepción debe completar y guardar los huéspedes y marcar que verificó las identidades. La API vuelve a comprobar estado, cantidad, nombres, documentos y versión bajo los mismos bloqueos que la reserva. Si otra persona cambió los huéspedes después de verificarlos, se requiere actualizar y revisar de nuevo. El check-in deja constancia de la verificación y del usuario en Auditoria.

## Concurrencia y privacidad

Guardar reemplaza únicamente a los acompañantes, sincroniza el titular desde su expediente y cambia RowVersion de la reserva en una sola transacción. Un formulario anterior devuelve 409 sin sobrescribir los cambios. Guardar y registrar la entrada comparten el orden de bloqueo: cuenta, reserva y huéspedes.

Los documentos se guardan únicamente donde corresponden, en el registro de huéspedes. Los eventos de auditoría e historial indican la operación y su responsable sin copiar los documentos a los logs. La API obtiene el actor de la sesión autenticada; no admite un usuario, un titular o cantidades nuevas en el cuerpo de la solicitud.

## Actualización

Respaldar HotelBD y aplicar Base de datos/RegistroHuespedes.sql después de las migraciones anteriores. El esquema principal incluye este bloque para instalaciones nuevas. Publicar API y ambas webs juntas, y actualizar el APK.

Si la base se actualizó con versiones anteriores de los scripts, aplicar también `Base de datos/CorregirOpcionesProcedimientos.sql`. Ver [corrección de publicación SQL](Correccion-publicacion-sql.md).

Si IIS responde 405 al guardar huéspedes, publicar también el `web.config` de Hotel.API. Ver [corrección de WebDAV en IIS](Correccion-IIS-WebDAV.md).

El nuevo check-in requiere identidadVerificada y versionHuespedes. La web actualizada los envía después de completar y revisar la lista. Las pantallas antiguas de recepción deben actualizarse; los endpoints anteriores de consulta se conservan.

## Contratos

- GET /api/HuespedReservacion/reservacion/{id}/registro: cantidades, lista, permisos, estado completo y RowVersion.
- PUT /api/HuespedReservacion/reservacion/{id}/acompanantes: RowVersion y lista de acompañantes, sin modificar el titular ni la cantidad de huéspedes reservada.
- POST /api/Estadia/{id}/check-in: añade identidadVerificada y versionHuespedes a los parámetros existentes.
