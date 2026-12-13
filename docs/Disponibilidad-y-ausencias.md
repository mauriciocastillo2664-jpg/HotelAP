# Disponibilidad y ausencias

El catálogo de clientes consulta de nuevo cada 15 segundos mientras está visible y conectado, y al regresar a la pantalla o recuperar conexión. Conserva los filtros y los resultados durante la actualización. La hora mostrada corresponde a la última consulta correcta; un error se informa sin afirmar disponibilidad actual.

El servidor vuelve a comprobar la disponibilidad dentro de la transacción de creación y bloquea la habitación. La actualización visual es orientativa: solo una reserva confirmada por el servidor adjudica el cupo.

## Ausencias

Ejecutar `Base de datos/AusenciasReservaciones.sql` tras respaldar HotelBD. Para activar el proceso en IIS, configurar `Reservaciones:ProcesarAusencias` a `true` en la configuración privada. Sin esa opción permanece desactivado.

El proceso se ejecuta al iniciar la API y cada minuto, en lotes de hasta 100. Considera ausentes las reservas pendientes o confirmadas cuya fecha de entrada ya pasó, según el día de Costa Rica, siempre que no tengan estadía ni factura. Si la API estuvo apagada, procesa los pendientes al reiniciar. IIS debe estar activo para ejecutar la tarea.

La ausencia queda como **Cancelada**, con el motivo **Ausencia** visible en el detalle, historial y auditoría. Esto conserva la compatibilidad con la web de empleados y libera las noches futuras de esa reserva. No cambia el estado físico de limpieza o mantenimiento de la habitación.

No se alteran abonos, no se cobran penalizaciones nuevas y no hay devolución automática. La cuenta se anula mediante el procedimiento existente, conservando lo abonado para la revisión del personal. Las estadías iniciadas, las llegadas de hoy y las reservas futuras no se procesan. Cada reserva se comprueba de nuevo bajo bloqueo y el check-in también valida su estado bajo esos mismos bloqueos.
