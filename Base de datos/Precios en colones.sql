-- los precios de prueba estaban en dólares; se pasan a colones
-- solo cambia lo que todavía tiene el precio viejo, así no pisa precios que ya se editaron
USE HotelBD;
GO
-- sqlcmd las trae apagadas y los procedimientos guardan el valor con que se crearon
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO
SET XACT_ABORT ON;
SET NOCOUNT ON;

BEGIN TRANSACTION;

UPDATE pl SET Precio = n.Precio
FROM Platillos pl
INNER JOIN (VALUES
    (N'Desayuno Típico', 5500.00),
    (N'Pancakes con Frutas', 4500.00),
    (N'Ceviche de Pescado', 6000.00),
    (N'Nachos Supremos', 5500.00),
    (N'Filete a la Parrilla', 13500.00),
    (N'Pasta Alfredo', 8500.00),
    (N'Hamburguesa de la Casa', 7500.00),
    (N'Tres Leches', 3200.00),
    (N'Brownie con Helado', 3500.00),
    (N'Jugo Natural', 2000.00),
    (N'Café Americano', 1500.00),
    (N'Piña Colada', 4500.00),
    (N'Cerveza Nacional', 1800.00)
) n(Nombre, Precio) ON n.Nombre = pl.Nombre
WHERE pl.Precio < 100;

UPDATE t SET PrecioBasePorNoche = n.Precio, CargoPersonaAdicional = n.Cargo
FROM TiposHabitacion t
INNER JOIN (VALUES
    (N'Simple', 32000.00, 8000.00),
    (N'Doble Estándar', 48000.00, 10000.00),
    (N'Suite Ejecutiva', 90000.00, 15000.00),
    (N'Suite Presidencial', 195000.00, 22000.00),
    (N'Familiar', 78000.00, 10000.00)
) n(Nombre, Precio, Cargo) ON n.Nombre = t.Nombre
WHERE t.PrecioBasePorNoche < 1000;

UPDATE Descuentos SET Valor = 10000.00
WHERE Codigo = 'BIENVENIDA' AND Tipo = 'MontoFijo' AND Valor < 100;

COMMIT TRANSACTION;

-- las reservaciones, pedidos y facturas que ya existen conservan sus montos
SELECT Nombre, Precio FROM Platillos ORDER BY CategoriaId, Nombre;
SELECT Nombre, PrecioBasePorNoche, CargoPersonaAdicional FROM TiposHabitacion ORDER BY Id;
SELECT Nombre, Codigo, Tipo, Valor FROM Descuentos ORDER BY Id;
