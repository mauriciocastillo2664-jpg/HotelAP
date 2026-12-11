-- cajero ve clientes para saber a quién cobra; supervisor ve facturas antes de reversar
USE HotelBD;
GO
SET XACT_ABORT ON;
SET NOCOUNT ON;

BEGIN TRANSACTION;

INSERT INTO RolPermisos (RolId, PermisoId)
SELECT r.Id, p.Id
FROM (VALUES ('Cajero', 'Clientes.Leer'), ('Supervisor', 'Facturas.Ver')) m(Rol, Permiso)
INNER JOIN Roles r ON r.Nombre = m.Rol
INNER JOIN Permisos p ON p.Codigo = m.Permiso
WHERE NOT EXISTS (SELECT 1 FROM RolPermisos rp WHERE rp.RolId = r.Id AND rp.PermisoId = p.Id);

COMMIT TRANSACTION;

-- los permisos van en el token: hay que volver a iniciar sesión para verlos
SELECT r.Nombre AS Rol, p.Codigo AS Permiso
FROM RolPermisos rp
INNER JOIN Roles r ON r.Id = rp.RolId
INNER JOIN Permisos p ON p.Id = rp.PermisoId
WHERE r.Nombre IN ('Cajero', 'Supervisor')
ORDER BY r.Nombre, p.Codigo;
