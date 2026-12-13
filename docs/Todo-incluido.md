# Todo incluido

## Uso

Al reservar desde clientes o recepción, elegir «Agregar todo incluido». Se muestran las tarifas vigentes, el importe según adultos, niños y noches, y el IVA estimado. El hotel calcula y valida los montos finales.

Las tarifas iniciales son CRC 35 000 por adulto y CRC 17 500 por niño, por noche, adicionales al hospedaje y antes del IVA configurado. El administrador las cambia en **Administración → Configuración → Reservaciones**, mediante los parámetros `TodoIncluidoAdultoPorNoche` y `TodoIncluidoNinoPorNoche`.

Los descuentos de hospedaje se aplican al alojamiento, sin reducir el adicional del plan.

Solo se aceptan tarifas positivas, hasta CRC 1 000 000, con dos decimales. Cambiar una tarifa afecta reservas nuevas. Cada reserva conserva sus tarifas; cambiar sus fechas o huéspedes recalcula el plan usando los precios que contrató. La aplicación avisa y solicita revisar el resumen si la tarifa cambió antes de confirmar.

El plan se elige al crear la reserva. No convierte reservas anteriores en todo incluido.

## Consumos y factura

La cobertura requiere check-in y estadía activa; termina al registrar el check-out o a la fecha y hora de salida contratadas. Incluye todo el menú disponible y el recargo de room service. No cubre pedidos programados fuera de esa vigencia. Elegir el plan sin haber llegado todavía no habilita consumos gratuitos.

Los pedidos conservan productos, cantidades y precios de catálogo. Se registra cobertura del 100 %, impuestos del consumo en cero y total en cero. Tienen una factura propia y una cuenta saldada, sin abonos ni movimientos bancarios inventados. No se suman de nuevo a la cuenta de habitación.

El cliente consulta el documento desde **Mis pedidos → Ver comprobante**. Cocina sigue procesando el pedido normalmente. Puede cancelarse antes de preparación; se conserva el comprobante histórico en cero y la cancelación en el historial. Una confirmación repetida recupera el mismo pedido y factura.

Si el cliente esperaba cobertura y la estadía cambió, el servidor rechaza el pedido en lugar de convertirlo silenciosamente en un cobro. El hospedaje y el precio del plan se pagan con las mismas opciones existentes de anticipo, saldo completo o recepción. La factura de salida separa el importe del plan y lo cobra una sola vez.

## Actualización

Respaldar HotelBD. Aplicar `Base de datos/TodoIncluido.sql` **después de las migraciones anteriores**, antes de publicar la API. El script agrega columnas y parámetros sin alterar reservas ni pedidos previos. Permite repetirse conservando las tarifas editadas. El esquema principal ya incorpora todo incluido para bases nuevas.

Publicar la API, Hotel.Web y Hotel.Mobil; sincronizar Android y generar el APK actualizado. No cambiar la configuración privada de IIS. Los APK anteriores siguen permitiendo hospedaje normal; para elegir el plan y ver su cobertura usar la versión nueva.

## Verificación realizada

Pruebas en una base temporal aislada: tarifas iniciales, administrador y denegación a huéspedes, valores inválidos, precio desactualizado, conservación de tarifa al modificar noches, migración repetida, cobertura solo con check-in, room service en cero, factura y líneas compensadas, ausencia de abonos, idempotencia, cocina, cancelación, salida sin doble cobro y fin de cobertura.

En navegador: reserva con tarifa actual, menú cubierto, comprobante en cero y tamaños 320, 390 y 1280 píxeles. También se ejecutaron las pruebas de la web de empleados y las regresiones existentes de pagos y reservas.
