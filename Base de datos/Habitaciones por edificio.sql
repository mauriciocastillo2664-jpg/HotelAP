SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

-- borra las habitaciones de prueba sin edificio y agrega las nuevas por edificio
USE HotelBD;
GO
SET XACT_ABORT ON;
SET NOCOUNT ON;

BEGIN TRANSACTION;

-- 101 y 201 tienen reservaciones y facturas de prueba: se renombran en vez de borrarlas
UPDATE h SET Numero = c.Nuevo
FROM Habitaciones h
INNER JOIN (VALUES ('101', 'A-101'), ('201', 'A-201')) c(Viejo, Nuevo) ON c.Viejo = h.Numero
WHERE NOT EXISTS (SELECT 1 FROM Habitaciones o WHERE o.Numero = c.Nuevo);

DECLARE @Viejas TABLE (Id INT PRIMARY KEY, Numero NVARCHAR(10));
INSERT INTO @Viejas (Id, Numero)
SELECT Id, Numero FROM Habitaciones WHERE Numero NOT LIKE '[A-Z]-%';

-- si otra ya se usó en reservaciones o pedidos se deshace todo, incluido el cambio de nombre
IF EXISTS (SELECT 1 FROM ReservacionHabitaciones r INNER JOIN @Viejas v ON v.Id = r.HabitacionId)
   OR EXISTS (SELECT 1 FROM PedidosRestaurante p INNER JOIN @Viejas v ON v.Id = p.HabitacionId)
BEGIN
    SELECT v.Numero,
           (SELECT COUNT(*) FROM ReservacionHabitaciones r WHERE r.HabitacionId = v.Id) AS Reservaciones,
           (SELECT COUNT(*) FROM PedidosRestaurante p WHERE p.HabitacionId = v.Id) AS Pedidos
    FROM @Viejas v
    WHERE EXISTS (SELECT 1 FROM ReservacionHabitaciones r WHERE r.HabitacionId = v.Id)
       OR EXISTS (SELECT 1 FROM PedidosRestaurante p WHERE p.HabitacionId = v.Id);
    THROW 50001, N'Estas habitaciones tienen reservaciones o pedidos; no se borró nada.', 1;
END

DELETE a FROM HabitacionAmenidades a INNER JOIN @Viejas v ON v.Id = a.HabitacionId;
DELETE f FROM HabitacionFotos f INNER JOIN @Viejas v ON v.Id = f.HabitacionId;
DELETE h FROM HistorialEstadoHabitacion h INNER JOIN @Viejas v ON v.Id = h.HabitacionId;
DELETE h FROM Habitaciones h INNER JOIN @Viejas v ON v.Id = h.Id;

-- estados: 1 disponible, 4 en limpieza, 5 en mantenimiento
DECLARE @Nuevas TABLE (Numero NVARCHAR(10), Piso INT, Tipo NVARCHAR(50), EstadoId INT);
INSERT INTO @Nuevas VALUES
('A-101', 1, N'Simple', 1),
('A-102', 1, N'Simple', 4),
('A-201', 2, N'Doble Estándar', 1),
('A-202', 2, N'Doble Estándar', 1),
('B-101', 1, N'Familiar', 1),
('B-102', 1, N'Familiar', 5),
('B-201', 2, N'Doble Estándar', 1),
('B-202', 2, N'Suite Ejecutiva', 1),
('C-101', 1, N'Suite Ejecutiva', 1),
('C-201', 2, N'Suite Ejecutiva', 1),
('C-301', 3, N'Suite Presidencial', 1),
('C-302', 3, N'Suite Presidencial', 1);

-- se saltan las que ya existan por si el script se corre dos veces
DELETE n FROM @Nuevas n WHERE EXISTS (SELECT 1 FROM Habitaciones h WHERE h.Numero = n.Numero);

IF EXISTS (SELECT 1 FROM @Nuevas n WHERE NOT EXISTS (SELECT 1 FROM TiposHabitacion t WHERE t.Nombre = n.Tipo))
    THROW 50001, N'Falta algún tipo de habitación en la base; no se hizo ningún cambio.', 1;

INSERT INTO Habitaciones (Numero, Piso, TipoHabitacionId, EstadoHabitacionId)
SELECT n.Numero, n.Piso, t.Id, n.EstadoId
FROM @Nuevas n INNER JOIN TiposHabitacion t ON t.Nombre = n.Tipo;

-- fotos: la principal y la del baño, igual que el script de la base
INSERT INTO HabitacionFotos (HabitacionId, Url, Descripcion, EsPrincipal, Orden)
SELECT h.Id, '/assets/habitaciones/' + f.Archivo + '.jpg', N'Habitación', 1, 1
FROM @Nuevas n
INNER JOIN Habitaciones h ON h.Numero = n.Numero
INNER JOIN (VALUES (N'Simple', 'simple'), (N'Doble Estándar', 'doble'), (N'Familiar', 'familiar'),
                   (N'Suite Ejecutiva', 'suite-ejecutiva'), (N'Suite Presidencial', 'suite-presidencial')) f(Tipo, Archivo)
        ON f.Tipo = n.Tipo
UNION ALL
SELECT h.Id, '/assets/habitaciones/' + f.Archivo + '-bano.jpg', N'Baño', 0, 2
FROM @Nuevas n
INNER JOIN Habitaciones h ON h.Numero = n.Numero
INNER JOIN (VALUES (N'Simple', 'simple'), (N'Doble Estándar', 'doble'), (N'Familiar', 'familiar'),
                   (N'Suite Ejecutiva', 'suite-ejecutiva'), (N'Suite Presidencial', 'suite-presidencial')) f(Tipo, Archivo)
        ON f.Tipo = n.Tipo;

-- la amenidad se llamaba Cocineta en la primera versión de la base
UPDATE Amenidades SET Nombre = N'Cocina equipada'
WHERE Nombre = N'Cocineta' AND NOT EXISTS (SELECT 1 FROM Amenidades WHERE Nombre = N'Cocina equipada');
UPDATE TiposHabitacion SET Descripcion = N'Dos ambientes con cocina equipada'
WHERE Nombre = N'Familiar' AND Descripcion = N'Dos ambientes con cocineta';

INSERT INTO HabitacionAmenidades (HabitacionId, AmenidadId)
SELECT h.Id, a.Id
FROM (VALUES
    (N'Simple', N'Aire acondicionado'), (N'Simple', N'Smart TV'), (N'Simple', N'WiFi'),
    (N'Doble Estándar', N'Aire acondicionado'), (N'Doble Estándar', N'Smart TV'), (N'Doble Estándar', N'WiFi'), (N'Doble Estándar', N'Minibar'),
    (N'Familiar', N'Aire acondicionado'), (N'Familiar', N'Smart TV'), (N'Familiar', N'WiFi'), (N'Familiar', N'Minibar'), (N'Familiar', N'Cocina equipada'),
    (N'Suite Ejecutiva', N'Aire acondicionado'), (N'Suite Ejecutiva', N'Smart TV'), (N'Suite Ejecutiva', N'WiFi'), (N'Suite Ejecutiva', N'Minibar'),
    (N'Suite Ejecutiva', N'Balcón'), (N'Suite Ejecutiva', N'Vista al mar'), (N'Suite Ejecutiva', N'Cama king'),
    (N'Suite Presidencial', N'Aire acondicionado'), (N'Suite Presidencial', N'Smart TV'), (N'Suite Presidencial', N'WiFi'), (N'Suite Presidencial', N'Minibar'),
    (N'Suite Presidencial', N'Balcón'), (N'Suite Presidencial', N'Vista al mar'), (N'Suite Presidencial', N'Cama king'), (N'Suite Presidencial', N'Jacuzzi')
) m(Tipo, Amenidad)
INNER JOIN @Nuevas n ON n.Tipo = m.Tipo
INNER JOIN Habitaciones h ON h.Numero = n.Numero
INNER JOIN Amenidades a ON a.Nombre = m.Amenidad;

COMMIT TRANSACTION;

SELECT h.Numero, h.Piso, t.Nombre AS Tipo, e.Nombre AS Estado,
       (SELECT COUNT(*) FROM HabitacionFotos f WHERE f.HabitacionId = h.Id) AS Fotos,
       (SELECT COUNT(*) FROM HabitacionAmenidades a WHERE a.HabitacionId = h.Id) AS Amenidades
FROM Habitaciones h
INNER JOIN TiposHabitacion t ON t.Id = h.TipoHabitacionId
INNER JOIN EstadosHabitacion e ON e.Id = h.EstadoHabitacionId
ORDER BY h.Numero;
