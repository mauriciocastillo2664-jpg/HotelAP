-- datos del hotel con la marca, descripciones de los permisos y vigencia del código de recuperación
USE HotelBD;
GO
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO
SET XACT_ABORT ON;
SET NOCOUNT ON;

BEGIN TRANSACTION;

-- solo cambia lo que sigue con el valor de fábrica, así no pisa lo editado en Configuración
UPDATE Parametros SET Valor = N'Hotel Palmera Dorada' WHERE Clave = 'NombreHotel' AND Valor = N'Hotel BD';
UPDATE Parametros SET Valor = N'reservas@palmeradorada.com' WHERE Clave = 'CorreoHotel' AND Valor = N'reservas@hotelbd.com';
UPDATE Parametros SET Valor = N'15' WHERE Clave = 'MinutosTokenRecuperacion' AND Valor = N'30';

UPDATE p SET Descripcion = d.Descripcion
FROM Permisos p
INNER JOIN (VALUES
    (N'Usuarios.Gestionar', N'Crear cuentas, editarlas, cambiar su estado y asignar roles'),
    (N'Parametros.Editar', N'Cambiar la configuración general y las temporadas altas'),
    (N'Auditoria.Ver', N'Consultar el registro de auditoría'),
    (N'Clientes.Leer', N'Consultar los datos de los clientes'),
    (N'Clientes.Editar', N'Registrar y modificar clientes'),
    (N'Habitaciones.Leer', N'Consultar las habitaciones, su estado y sus amenidades'),
    (N'Habitaciones.Editar', N'Crear y modificar habitaciones, tipos y amenidades'),
    (N'Habitaciones.CambiarEstado', N'Pasar una habitación a limpieza, mantenimiento o bloqueo'),
    (N'Reservaciones.Leer', N'Consultar las reservaciones y su historial'),
    (N'Reservaciones.Crear', N'Crear reservaciones'),
    (N'Reservaciones.Modificar', N'Cambiar las fechas o los datos de una reservación'),
    (N'Reservaciones.Cancelar', N'Cancelar reservaciones'),
    (N'Ajustes.Autorizar', N'Autorizar cargos o rebajas en la cuenta de una reservación'),
    (N'Estadias.CheckIn', N'Registrar la entrada de los huéspedes'),
    (N'Estadias.CheckOut', N'Registrar la salida y emitir la factura'),
    (N'Cargos.Registrar', N'Registrar cargos adicionales a la estadía'),
    (N'Pagos.Leer', N'Consultar los pagos y los saldos'),
    (N'Pagos.Registrar', N'Registrar pagos y cobrar pedidos'),
    (N'Pagos.Reversar', N'Reversar pagos ya registrados'),
    (N'Facturas.Ver', N'Consultar facturas y reenviarlas por correo'),
    (N'Menu.Editar', N'Administrar las categorías y los platillos del menú'),
    (N'Pedidos.Gestionar', N'Ver todos los pedidos y cambiar su estado en la cocina'),
    (N'Pedidos.Crear', N'Tomar pedidos para los clientes'),
    (N'Reportes.Ver', N'Consultar y descargar reportes'),
    (N'Descuentos.Gestionar', N'Crear y modificar descuentos'),
    (N'Perfil.Propio', N'Consultar y editar el perfil propio (app de clientes)'),
    (N'Reservaciones.Propias', N'Consultar y crear reservaciones propias (app de clientes)'),
    (N'Pedidos.Propios', N'Consultar y hacer pedidos propios (app de clientes)')
) d(Codigo, Descripcion) ON d.Codigo = p.Codigo
WHERE p.Descripcion IS NULL;

COMMIT TRANSACTION;

SELECT Clave, Valor FROM Parametros WHERE Clave IN ('NombreHotel', 'CorreoHotel', 'MinutosTokenRecuperacion', 'HorasTokenVerificacion');
SELECT Codigo, Descripcion FROM Permisos ORDER BY Id;
