# Pagos de huéspedes desde la app

## Flujo de uso

- En una reservación pendiente, el cliente puede pagar el anticipo o el saldo completo. Al cubrir el anticipo se confirma la reservación; los pagos posteriores descuentan el saldo actual.
- Los pedidos independientes del restaurante se pueden pagar completos desde la app o con el personal. Al liquidarlos se emite la factura y se encola su correo.
- Un pedido cargado a la habitación se paga dentro de la cuenta de la reservación, sin volver a cobrarlo por separado.
- Elegir «Pagar en el hotel» informa el saldo y no registra un abono. Recepción utiliza los controladores existentes de abonos y pagos de pedidos.
- Pagar por adelantado la reservación no adelanta el check-in, check-out ni la factura de salida. Los cargos posteriores vuelven a aparecer en el saldo.

## Formulario de tarjeta

El formulario admite números de prueba de 13 a 19 dígitos que pasen la validación de Luhn, con espacios o guiones opcionales. Para el vencimiento se pueden escribir los cuatro dígitos y el formulario agrega la barra. Acepta meses de 01 a 12 y el vencimiento se considera vigente hasta el final del mes indicado. El nombre debe tener al menos tres caracteres y el código de seguridad debe tener tres o cuatro dígitos. La validación se hace en el formulario, sin consultar a un banco. Para las pruebas podés usar el número `4111 1111 1111 1111` con un vencimiento vigente y un código inventado.

No muestra un botón de autocompletado ni mensajes de tarjeta de prueba. Las pantallas usan «Tarjeta», «Pago desde la app» y «Cobros en recepción». Los reportes distinguen los canales con esas etiquetas, también al descargar Excel.

El funcionamiento del proyecto sigue siendo una simulación sin pasarela bancaria. No se transmiten, almacenan ni registran el nombre de la tarjeta, el número, el código o el vencimiento: el formulario se borra antes de confirmar el pago. Los contratos de la API continúan recibiendo solamente recurso, monto esperado e identificador de solicitud.

El método interno «Pago simulado», las referencias SIM- y los eventos de auditoría se conservan para distinguir estos movimientos. Los registros históricos no se reescriben. Los filtros financieros mantienen su clasificación y los pagos desde app se incluyen al seleccionar su opción en el reporte.

## Instalación del backend

Para una base existente, respaldar HotelBD y ejecutar `Base de datos/PagosDesdeApp.sql` antes de publicar la API. El script actualiza únicamente `sp_PagarPedido` y `sp_CambiarEstadoPedido` y permite volver a ejecutarlo. Para una base nueva, el script principal ya incorpora los cambios.

Conservar la configuración privada `PagosSimulados:Habilitado`. La demostración sigue deshabilitada por defecto fuera del entorno de desarrollo; en el IIS de pruebas se habilita en su configuración privada.

## Contratos y concurrencia

Los POST `/api/PagoSimulado/anticipo`, `/saldo` y `/pedido` reciben únicamente el identificador del recurso, `solicitudId` y `montoEsperado`. El servidor comprueba usuario activo, permiso, pertenencia, estado y monto vigente. Los datos adicionales de tarjeta se rechazan.

Una solicitud repetida devuelve el mismo comprobante. Los cobros desde app y recepción bloquean la misma cuenta. Un monto desactualizado o un conflicto de concurrencia requiere consultar de nuevo el saldo. Si se pierde la respuesta, la app conserva la solicitud en memoria para reintentar sin duplicar el pago.

Las cuentas se consultan directamente mediante GET `/api/Pago/reservacion/{id}/cuenta` o `/api/Pago/pedido/{id}/cuenta`, sin depender de las primeras 100 cuentas de un cliente.

## Verificación

Desde `Hotel.Mobil`, ejecutar `npm run test:pagos` y `npm run build:web`. Las pruebas cubren formato de tarjeta, recepción sin abono, anticipo, saldo completo, reintentos, doble clic, cambio de recurso y formato de importes.

También se verificaron contra una base temporal aislada: permisos, propiedad, saldo cambiado, app y recepción simultáneas, solicitud repetida, pedido con abonos previos, factura y cancelación concurrente. En navegador se comprobaron los tamaños de 320, 390 y 1280 píxeles y una respuesta perdida después de registrar el pago.


## Verificación del formulario actualizado

Se verificaron 13 pruebas del formulario y 22 de sesión. En una base temporal aislada pasaron 77 comprobaciones SQL/API, incluyendo clasificación y etiquetas de los reportes. El recorrido de navegador utilizó el número inventado 1122334455667788, vencimiento 1229 y código 428: anticipo, saldo, respuesta perdida con reintento sin duplicar y pedido independiente con factura. Se revisaron anchos de 320, 390 y 1280 píxeles. La captura de solicitudes confirmó que no se enviaron los campos de tarjeta.

La web de empleados informó 283 pruebas correctas; su ejecutor permaneció abierto después del resultado y se cerraron únicamente los procesos de esa ejecución. La compilación de producción se completó por separado. La API y ambas webs fueron publicadas conservando la configuración privada de IIS y se comprobaron sus respuestas.
