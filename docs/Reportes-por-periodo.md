# Reportes por período y panel de operación

El inicio de Hotel.Web muestra el panel a cuentas con `Reportes.Ver`. La opción
Administración → Reportes por período permite consultar y descargar Excel. Se
conservan las consultas generales existentes.

## Definiciones de los datos

| Reporte | Criterio |
| --- | --- |
| Ocupación | Una fila por día, tipo y estado actual de habitación. Noches de estadías reales, reservas vigentes y porcentaje sobre habitaciones activas actuales. |
| Reservaciones | Reservas cuya estadía intersecta el período; filtros por cliente, tipo y estado. El total es el de la reserva completa. |
| Cobros | Abonos actualmente confirmados por fecha de registro, método y origen. Excluye reversados, reembolsados y pagos simulados; estos últimos se pueden incluir expresamente. |
| Ventas | Unidades y subtotal de platillos de pedidos entregados creados en el período; ordenados por unidades. El valor de catálogo no incluye impuestos, descuentos ni recargos. Separa unidades y valor de consumos cubiertos por todo incluido y fuera del plan; los cobros se consultan en su reporte específico. |
| Saldos | Saldo actual positivo de cuentas de reservaciones que intersectan el período; excluye cuentas anuladas. |
| Preparación | Historial desde EnPreparacion hasta Listo de pedidos que pasaron a Listo dentro del período; excluye cancelados. La estimación proviene del menú actual. |

Las fechas son inclusivas y corresponden a Costa Rica. Las noches de una reserva
usan un intervalo con salida exclusiva: una salida hoy no reserva la noche de hoy.
Los estados e inventario de habitaciones son actuales; el reporte no reconstruye
inventarios históricos. Los saldos tampoco son cierres contables históricos.

El panel distingue estadías abiertas, llegadas confirmadas, salidas previstas para
hoy o vencidas, pedidos activos y demorados. Separa cobros registrados y simulados.
El saldo pendiente incluye todas las cuentas vigentes. Muestra hasta diez alertas
priorizadas e informa el total. Se actualiza al recibir avisos y cada minuto.

## Exportación y permisos

- Los endpoints privados de `ReportesPeriodo` verifican `Reportes.Ver` en LN.
- Período máximo: 366 días. Paginación SQL: 1–100 filas por página.
- El Excel usa todos los resultados del filtro aplicado, independientemente de la página visible.
- Máximo 10 000 filas por archivo. Si se supera, se rechaza la descarga y se solicita acotar el filtro; no se devuelve un archivo parcial.
- La exportación registra usuario, filtros y número de filas en Auditoria.
- El archivo es OOXML `.xlsx`, sin macros ni fórmulas generadas desde datos de usuarios. Los importes son celdas numéricas.
- Cambiar el formulario no modifica los datos mostrados o descargados hasta aplicar el filtro.

## Arquitectura y publicación

Dominio contiene contratos e interfaces; AccesoDatos ejecuta consultas de lectura;
LogicaNegocio valida fechas, filtros y permisos; el controlador entrega JSON o Excel.
El generador XLSX utiliza las bibliotecas XML y ZIP de .NET.

Este bloque no requiere migración SQL. Se publican la API y Hotel.Web conservando
la configuración privada de IIS. La dependencia Microsoft.Bcl.Cryptography se fija
en 10.0.16 para incorporar su corrección de seguridad. No se cambia la rama master.

## Validación realizada

Base temporal independiente con reservas, estadías, abonos, reversos, pagos simulados
y pedidos de prueba. Se verificaron filtros, límites de fechas, intervalos de salida,
paginación, acceso anónimo, acceso de huésped rechazado, separación de cobros,
auditoría y rechazo de exportaciones de más de 10 000 filas. El navegador se probó
en 390 y 1366 píxeles, incluyendo pérdida de conexión, reintento y errores de descarga.
Los archivos se abrieron con un lector XLSX para comprobar filas completas,
importes numéricos, acentos y protección frente a fórmulas en textos.

El Excel incluye las mismas columnas de cobertura del todo incluido que la pantalla. Las cantidades y valores de ambas categorías suman sus totales; los pedidos cancelados no se incluyen.


Las etiquetas visibles de cobros distinguen recepción y app. Los registros del canal interno de demostración se presentan como «Tarjeta (app)»; no se cambia la clasificación interna, el criterio de inclusión ni los importes. El Excel usa las mismas etiquetas que la consulta. La auditoría presenta nombres de acciones de pago legibles y conserva los registros originales.
