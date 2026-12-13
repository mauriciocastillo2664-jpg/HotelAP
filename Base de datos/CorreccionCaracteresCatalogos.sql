SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

SET XACT_ABORT ON;
BEGIN TRANSACTION;

-- Reparar únicamente textos dañados conocidos del catálogo original.
UPDATE dbo.[TiposIdentificacion]
SET [Nombre] = N'Cédula de identidad'
WHERE [Nombre] COLLATE Latin1_General_100_BIN2 = N'C?dula de identidad';

UPDATE dbo.[TiposHabitacion]
SET [Nombre] = N'Doble Estándar'
WHERE [Nombre] COLLATE Latin1_General_100_BIN2 = N'Doble Est?ndar';

UPDATE dbo.[Amenidades]
SET [Nombre] = N'Balcón'
WHERE [Nombre] COLLATE Latin1_General_100_BIN2 = N'Balc?n';

UPDATE dbo.[Platillos]
SET [Nombre] = N'Café Americano'
WHERE [Nombre] COLLATE Latin1_General_100_BIN2 = N'Caf? Americano';

UPDATE dbo.[Platillos]
SET [Nombre] = N'Desayuno Típico'
WHERE [Nombre] COLLATE Latin1_General_100_BIN2 = N'Desayuno T?pico';

UPDATE dbo.[Platillos]
SET [Nombre] = N'Piña Colada'
WHERE [Nombre] COLLATE Latin1_General_100_BIN2 = N'Pi?a Colada';

UPDATE dbo.[Platillos]
SET [Descripcion] = N'Huevos, frijoles, plátano maduro y queso'
WHERE [Descripcion] COLLATE Latin1_General_100_BIN2 = N'Huevos, frijoles, pl?tano maduro y queso';

UPDATE dbo.[Platillos]
SET [Descripcion] = N'Pescado marinado en limón'
WHERE [Descripcion] COLLATE Latin1_General_100_BIN2 = N'Pescado marinado en lim?n';

UPDATE dbo.[Platillos]
SET [Descripcion] = N'Naranja, piña o sandía'
WHERE [Descripcion] COLLATE Latin1_General_100_BIN2 = N'Naranja, pi?a o sand?a';

UPDATE dbo.[Platillos]
SET [Descripcion] = N'Café recién hecho'
WHERE [Descripcion] COLLATE Latin1_General_100_BIN2 = N'Caf? reci?n hecho';

UPDATE dbo.[Platillos]
SET [Descripcion] = N'Ron, coco y piña'
WHERE [Descripcion] COLLATE Latin1_General_100_BIN2 = N'Ron, coco y pi?a';

UPDATE dbo.[Descuentos]
SET [Nombre] = N'Promoción de bienvenida'
WHERE [Nombre] COLLATE Latin1_General_100_BIN2 = N'Promoci?n de bienvenida';

UPDATE dbo.[Parametros]
SET [Descripcion] = N'% mínimo pagado para confirmar una reservación'
WHERE [Descripcion] COLLATE Latin1_General_100_BIN2 = N'% m?nimo pagado para confirmar una reservaci?n';

UPDATE dbo.[Parametros]
SET [Descripcion] = N'Hora límite de salida'
WHERE [Descripcion] COLLATE Latin1_General_100_BIN2 = N'Hora l?mite de salida';

UPDATE dbo.[Parametros]
SET [Descripcion] = N'% extra en las noches de viernes y sábado'
WHERE [Descripcion] COLLATE Latin1_General_100_BIN2 = N'% extra en las noches de viernes y s?bado';

UPDATE dbo.[Parametros]
SET [Descripcion] = N'% extra por llevar el pedido a la habitación'
WHERE [Descripcion] COLLATE Latin1_General_100_BIN2 = N'% extra por llevar el pedido a la habitaci?n';

UPDATE dbo.[Parametros]
SET [Descripcion] = N'Máximo de noches en una sola reservación'
WHERE [Descripcion] COLLATE Latin1_General_100_BIN2 = N'M?ximo de noches en una sola reservaci?n';

UPDATE dbo.[Parametros]
SET [Descripcion] = N'Prefijo del código de reservación'
WHERE [Descripcion] COLLATE Latin1_General_100_BIN2 = N'Prefijo del c?digo de reservaci?n';

UPDATE dbo.[Parametros]
SET [Descripcion] = N'Correo desde el que se envían y reciben los mensajes'
WHERE [Descripcion] COLLATE Latin1_General_100_BIN2 = N'Correo desde el que se env?an y reciben los mensajes';

UPDATE dbo.[Parametros]
SET [Descripcion] = N'Intentos de envío antes de marcar un correo como Fallido'
WHERE [Descripcion] COLLATE Latin1_General_100_BIN2 = N'Intentos de env?o antes de marcar un correo como Fallido';

UPDATE dbo.[Parametros]
SET [Descripcion] = N'Cancelando con más horas de anticipación se reembolsa lo abonado'
WHERE [Descripcion] COLLATE Latin1_General_100_BIN2 = N'Cancelando con m?s horas de anticipaci?n se reembolsa lo abonado';

UPDATE dbo.[Parametros]
SET [Descripcion] = N'Vigencia del código para recuperar la contraseña'
WHERE [Descripcion] COLLATE Latin1_General_100_BIN2 = N'Vigencia del c?digo para recuperar la contrase?a';

COMMIT TRANSACTION;
