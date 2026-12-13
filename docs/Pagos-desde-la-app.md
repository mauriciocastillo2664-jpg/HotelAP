# Pagos de huéspedes desde la app

## Flujo de uso

- En una reservación pendiente, el cliente puede pagar el anticipo o el saldo completo. Al cubrir el anticipo se confirma la reservación; los pagos posteriores descuentan el saldo actual.
- Los pedidos independientes del restaurante se pueden pagar completos desde la app o con el personal. Al liquidarlos se emite la factura y se encola su correo.
- Un pedido cargado a la habitación se paga dentro de la cuenta de la reservación, sin volver a cobrarlo por separado.
- Elegir «Pagar en el hotel» informa el saldo y no registra un abono. Recepción utiliza los controladores existentes de abonos y pagos de pedidos.
- Pagar por adelantado la reservación no adelanta el check-in, check-out ni la factura de salida. Los cargos posteriores vuelven a aparecer en el saldo.

## Tarjeta de prueba

El formulario utiliza exclusivamente el número `0000 0000 0000 0000`, código `000` y un vencimiento vigente en formato MM/AA. El botón «Usar tarjeta de prueba» completa un ejemplo.

Es una demostración sin cargos bancarios. Los datos del formulario se borran antes de enviar la confirmación y no se transmiten, almacenan ni registran en el servidor. El método interno «Pago simulado» y las referencias `SIM-` permiten distinguir estos movimientos en la auditoría y los reportes.

## Instalación del backend

Para una base existente, respaldar HotelBD y ejecutar `Base de datos/PagosDesdeApp.sql` antes de publicar la API. El script actualiza únicamente `sp_PagarPedido` y `sp_CambiarEstadoPedido` y permite volver a ejecutarlo. Para una base nueva, el script principal ya incorpora los cambios.

Conservar la configuración privada `PagosSimulados:Habilitado`. La demostración sigue deshabilitada por defecto fuera del entorno de desarrollo; en el IIS de pruebas se habilita en su configuración privada.

## Contratos y concurrencia

Los POST `/api/PagoSimulado/anticipo`, `/saldo` y `/pedido` reciben únicamente el identificador del recurso, `solicitudId` y `montoEsperado`. El servidor comprueba usuario activo, permiso, pertenencia, estado y monto vigente. Los datos adicionales de tarjeta se rechazan.

Una solicitud repetida devuelve el mismo comprobante. Los cobros desde app y recepción bloquean la misma cuenta. Un monto desactualizado o un conflicto de concurrencia requiere consultar de nuevo el saldo. Si se pierde la respuesta, la app conserva la solicitud en memoria para reintentar sin duplicar el pago.

Las cuentas se consultan directamente mediante GET `/api/Pago/reservacion/{id}/cuenta` o `/api/Pago/pedido/{id}/cuenta`, sin depender de las primeras 100 cuentas de un cliente.

## Verificación

Desde `Hotel.Mobil`, ejecutar `npm run test:pagos` y `npm run build:web`. Las pruebas cubren tarjeta ficticia, recepción sin abono, anticipo, saldo completo, reintentos, doble clic, cambio de recurso y formato de importes.

También se verificaron contra una base temporal aislada: permisos, propiedad, saldo cambiado, app y recepción simultáneas, solicitud repetida, pedido con abonos previos, factura y cancelación concurrente. En navegador se comprobaron los tamaños de 320, 390 y 1280 píxeles y una respuesta perdida después de registrar el pago.
