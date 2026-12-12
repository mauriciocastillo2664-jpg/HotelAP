SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
SET XACT_ABORT ON;
GO
IF OBJECT_ID(N'dbo.Mesas',N'U') IS NULL
BEGIN
 CREATE TABLE dbo.Mesas (
  Id INT IDENTITY PRIMARY KEY,
  Nombre NVARCHAR(30) NOT NULL UNIQUE,
  Capacidad INT NOT NULL CHECK(Capacidad BETWEEN 1 AND 12),
  Activa BIT NOT NULL DEFAULT 1);
 INSERT dbo.Mesas(Nombre,Capacidad) VALUES(N'Mesa 1',2),(N'Mesa 2',2),(N'Mesa 3',4),(N'Mesa 4',4),(N'Mesa 5',6),(N'Mesa 6',8);
END;
IF OBJECT_ID(N'dbo.ReservasMesa',N'U') IS NULL
BEGIN
 CREATE TABLE dbo.ReservasMesa (
  Id INT IDENTITY PRIMARY KEY,
  UsuarioId INT NOT NULL REFERENCES dbo.Usuarios(Id),
  ClienteId INT NOT NULL REFERENCES dbo.Clientes(Id),
  MesaId INT NOT NULL REFERENCES dbo.Mesas(Id),
  SolicitudId UNIQUEIDENTIFIER NOT NULL,
  Inicio DATETIME2(0) NOT NULL,
  Fin DATETIME2(0) NOT NULL,
  Personas INT NOT NULL CHECK(Personas BETWEEN 1 AND 12),
  Estado NVARCHAR(20) NOT NULL DEFAULT N'Confirmada' CHECK(Estado IN(N'Confirmada',N'Cancelada',N'Atendida',N'NoAsistio')),
  Observaciones NVARCHAR(300) NULL,
  MotivoCancelacion NVARCHAR(300) NULL,
  Version ROWVERSION NOT NULL,
  CONSTRAINT UQ_ReservaMesa_Solicitud UNIQUE(UsuarioId,SolicitudId),
  CONSTRAINT CK_ReservaMesa_Fechas CHECK(Fin>Inicio));
 CREATE INDEX IX_ReservasMesa_Intervalo ON dbo.ReservasMesa(MesaId,Inicio,Fin) INCLUDE(Estado);
END;
IF OBJECT_ID(N'dbo.Notificaciones',N'U') IS NULL
BEGIN
 CREATE TABLE dbo.Notificaciones (
  Id BIGINT IDENTITY PRIMARY KEY,
  UsuarioId INT NOT NULL REFERENCES dbo.Usuarios(Id),
  Permiso NVARCHAR(100) NOT NULL,
  Tipo NVARCHAR(30) NOT NULL,
  EntidadId INT NOT NULL,
  Mensaje NVARCHAR(300) NOT NULL,
  FechaUtc DATETIME2(0) NOT NULL DEFAULT SYSUTCDATETIME(),
  Leida BIT NOT NULL DEFAULT 0,
  Emitida BIT NOT NULL DEFAULT 0);
 CREATE INDEX IX_Notificaciones_Usuario ON dbo.Notificaciones(UsuarioId,Id DESC) INCLUDE(Leida);
 CREATE INDEX IX_Notificaciones_Emision ON dbo.Notificaciones(Emitida,Id) INCLUDE(UsuarioId);
END;
GO
CREATE OR ALTER TRIGGER dbo.tr_NotificarReservacion ON dbo.Reservaciones AFTER INSERT,UPDATE AS
BEGIN
 SET NOCOUNT ON;
 INSERT dbo.Notificaciones(UsuarioId,Permiso,Tipo,EntidadId,Mensaje)
 SELECT u.Id,N'Reservaciones.Propias',N'Reservacion',i.Id,
  N'Tu reservación '+i.Codigo+N' cambió. Consultá sus fechas, estado y pagos.'
 FROM inserted i LEFT JOIN deleted d ON d.Id=i.Id
 INNER JOIN dbo.Usuarios u ON u.ClienteId=i.ClienteId
 WHERE d.Id IS NULL OR i.EstadoReservacionId<>d.EstadoReservacionId OR i.FechaInicio<>d.FechaInicio OR i.FechaFin<>d.FechaFin OR i.Total<>d.Total;
 INSERT dbo.Notificaciones(UsuarioId,Permiso,Tipo,EntidadId,Mensaje)
 SELECT DISTINCT u.Id,N'Reservaciones.Leer',N'Reservacion',i.Id,N'Hay una nueva reservación o un cambio de estado: '+i.Codigo
 FROM inserted i LEFT JOIN deleted d ON d.Id=i.Id
 CROSS JOIN dbo.Usuarios u
 WHERE (d.Id IS NULL OR i.EstadoReservacionId<>d.EstadoReservacionId OR i.FechaInicio<>d.FechaInicio OR i.FechaFin<>d.FechaFin)
 AND EXISTS(SELECT 1 FROM dbo.UsuarioRoles ur JOIN dbo.RolPermisos rp ON rp.RolId=ur.RolId JOIN dbo.Permisos p ON p.Id=rp.PermisoId WHERE ur.UsuarioId=u.Id AND p.Codigo=N'Reservaciones.Leer');
END;
GO
CREATE OR ALTER TRIGGER dbo.tr_NotificarPedido ON dbo.PedidosRestaurante AFTER INSERT,UPDATE AS
BEGIN
 SET NOCOUNT ON;
 INSERT dbo.Notificaciones(UsuarioId,Permiso,Tipo,EntidadId,Mensaje)
 SELECT u.Id,N'Pedidos.Propios',N'Pedido',i.Id,N'Tu pedido cambió. Consultá su estado y detalle.'
 FROM inserted i LEFT JOIN deleted d ON d.Id=i.Id JOIN dbo.Usuarios u ON u.ClienteId=i.ClienteId
 WHERE d.Id IS NULL OR i.EstadoPedidoId<>d.EstadoPedidoId;
 INSERT dbo.Notificaciones(UsuarioId,Permiso,Tipo,EntidadId,Mensaje)
 SELECT DISTINCT u.Id,N'Pedidos.Gestionar',N'Pedido',i.Id,N'Hay un pedido nuevo o actualizado en restaurante.'
 FROM inserted i LEFT JOIN deleted d ON d.Id=i.Id CROSS JOIN dbo.Usuarios u
 WHERE (d.Id IS NULL OR i.EstadoPedidoId<>d.EstadoPedidoId)
 AND EXISTS(SELECT 1 FROM dbo.UsuarioRoles ur JOIN dbo.RolPermisos rp ON rp.RolId=ur.RolId JOIN dbo.Permisos p ON p.Id=rp.PermisoId WHERE ur.UsuarioId=u.Id AND p.Codigo=N'Pedidos.Gestionar');
END;
GO
CREATE OR ALTER TRIGGER dbo.tr_NotificarMesa ON dbo.ReservasMesa AFTER INSERT,UPDATE AS
BEGIN
 SET NOCOUNT ON;
 INSERT dbo.Notificaciones(UsuarioId,Permiso,Tipo,EntidadId,Mensaje)
 SELECT i.UsuarioId,N'Pedidos.Propios',N'Mesa',i.Id,N'Tu reserva de mesa está '+LOWER(i.Estado)+N'.'
 FROM inserted i LEFT JOIN deleted d ON d.Id=i.Id WHERE d.Id IS NULL OR i.Estado<>d.Estado;
 INSERT dbo.Notificaciones(UsuarioId,Permiso,Tipo,EntidadId,Mensaje)
 SELECT DISTINCT u.Id,N'Pedidos.Gestionar',N'Mesa',i.Id,N'Hay una reserva de mesa nueva o actualizada.'
 FROM inserted i LEFT JOIN deleted d ON d.Id=i.Id CROSS JOIN dbo.Usuarios u
 WHERE (d.Id IS NULL OR i.Estado<>d.Estado)
 AND EXISTS(SELECT 1 FROM dbo.UsuarioRoles ur JOIN dbo.RolPermisos rp ON rp.RolId=ur.RolId JOIN dbo.Permisos p ON p.Id=rp.PermisoId WHERE ur.UsuarioId=u.Id AND p.Codigo=N'Pedidos.Gestionar');
END;
GO
CREATE OR ALTER PROCEDURE dbo.sp_ReservarMesa
 @UsuarioId INT,@MesaId INT,@SolicitudId UNIQUEIDENTIFIER,@Inicio DATETIME2(0),@Fin DATETIME2(0),@Personas INT,@Observaciones NVARCHAR(300)=NULL
AS
BEGIN
 SET NOCOUNT ON;
 SET XACT_ABORT ON;
 BEGIN TRANSACTION;
 BEGIN TRY
  DECLARE @ClienteId INT,@Capacidad INT,@Id INT,@Bloqueo INT;
  DECLARE @Recurso NVARCHAR(255)=N'ReservaMesa:'+CONVERT(NVARCHAR(20),@UsuarioId)+N':'+CONVERT(NVARCHAR(40),@SolicitudId);
  EXEC @Bloqueo=sys.sp_getapplock @Resource=@Recurso,@LockMode=N'Exclusive',@LockOwner=N'Transaction',@LockTimeout=10000;
  IF @Bloqueo<0 THROW 50002,N'La reserva está en proceso. Reintentá la misma solicitud.',1;
  SELECT @ClienteId=u.ClienteId FROM dbo.Usuarios u WITH(HOLDLOCK)
  JOIN dbo.EstadosUsuario e ON e.Id=u.EstadoUsuarioId JOIN dbo.Clientes c WITH(HOLDLOCK) ON c.Id=u.ClienteId
  JOIN dbo.EstadosUsuario ec ON ec.Id=c.EstadoUsuarioId
  WHERE u.Id=@UsuarioId AND e.PermiteAcceso=1 AND ec.PermiteAcceso=1
  AND EXISTS(SELECT 1 FROM dbo.UsuarioRoles ur WITH(HOLDLOCK) JOIN dbo.RolPermisos rp WITH(HOLDLOCK) ON rp.RolId=ur.RolId JOIN dbo.Permisos p ON p.Id=rp.PermisoId WHERE ur.UsuarioId=u.Id AND p.Codigo=N'Pedidos.Propios');
  IF @ClienteId IS NULL THROW 50005,N'La cuenta no permite reservar mesas.',1;
  SELECT @Id=Id FROM dbo.ReservasMesa WHERE UsuarioId=@UsuarioId AND SolicitudId=@SolicitudId;
  IF @Id IS NOT NULL
  BEGIN
   IF NOT EXISTS(SELECT 1 FROM dbo.ReservasMesa WHERE Id=@Id AND MesaId=@MesaId AND Inicio=@Inicio AND Fin=@Fin AND Personas=@Personas AND ISNULL(Observaciones,N'')=ISNULL(@Observaciones,N''))
    THROW 50002,N'La solicitud ya corresponde a otra reservación.',1;
   COMMIT;
   SELECT @Id;
   RETURN;
  END;
  IF @Inicio<=DATEADD(HOUR,-6,SYSUTCDATETIME()) OR @Inicio>DATEADD(DAY,90,DATEADD(HOUR,-6,SYSUTCDATETIME()))
   OR DATEDIFF(MINUTE,@Inicio,@Fin) NOT BETWEEN 30 AND 180 OR CONVERT(DATE,@Inicio)<>CONVERT(DATE,@Fin)
   OR CONVERT(TIME,@Inicio)<'08:00' OR CONVERT(TIME,@Fin)>'22:00'
   THROW 50001,N'Usá una fecha futura, entre 08:00 y 22:00, por 30 a 180 minutos, hasta 90 días.',1;
  SELECT @Capacidad=Capacidad FROM dbo.Mesas WITH(UPDLOCK,HOLDLOCK) WHERE Id=@MesaId AND Activa=1;
  IF @Capacidad IS NULL OR @Personas<1 OR @Personas>@Capacidad THROW 50001,N'La mesa no está disponible para esa cantidad de personas.',1;
  IF EXISTS(SELECT 1 FROM dbo.ReservasMesa WHERE MesaId=@MesaId AND Estado IN(N'Confirmada',N'Atendida') AND Inicio<@Fin AND Fin>@Inicio)
   THROW 50002,N'Alguien reservó esa mesa. Consultá la disponibilidad otra vez.',1;
  INSERT dbo.ReservasMesa(UsuarioId,ClienteId,MesaId,SolicitudId,Inicio,Fin,Personas,Observaciones)
  VALUES(@UsuarioId,@ClienteId,@MesaId,@SolicitudId,@Inicio,@Fin,@Personas,@Observaciones);
  SET @Id=SCOPE_IDENTITY();
  INSERT dbo.Auditoria(UsuarioId,Accion,Entidad,EntidadId,Datos) VALUES(@UsuarioId,N'ReservarMesa',N'ReservaMesa',@Id,N'Reservación confirmada');
  COMMIT;
  SELECT @Id;
 END TRY
 BEGIN CATCH
  IF @@TRANCOUNT>0 ROLLBACK;
  THROW;
 END CATCH;
END;
GO
CREATE OR ALTER PROCEDURE dbo.sp_CambiarReservaMesa
 @UsuarioId INT,@Id INT,@Estado NVARCHAR(20),@Version VARBINARY(8),@Motivo NVARCHAR(300)
AS
BEGIN
 SET NOCOUNT ON;
 SET XACT_ABORT ON;
 BEGIN TRANSACTION;
 BEGIN TRY
  DECLARE @Propietario INT,@EstadoActual NVARCHAR(20),@Inicio DATETIME2(0),@Actual VARBINARY(8),@Personal BIT=0;
  IF NOT EXISTS(SELECT 1 FROM dbo.Usuarios u WITH(HOLDLOCK) JOIN dbo.EstadosUsuario e ON e.Id=u.EstadoUsuarioId
   WHERE u.Id=@UsuarioId AND e.PermiteAcceso=1 AND EXISTS(
    SELECT 1 FROM dbo.UsuarioRoles ur WITH(HOLDLOCK) JOIN dbo.RolPermisos rp WITH(HOLDLOCK) ON rp.RolId=ur.RolId
    JOIN dbo.Permisos p ON p.Id=rp.PermisoId WHERE ur.UsuarioId=u.Id AND p.Codigo IN(N'Pedidos.Propios',N'Pedidos.Gestionar')))
   THROW 50005,N'La cuenta ya no tiene permiso para cambiar reservas de mesas.',1;

  SELECT @Personal=1 FROM dbo.UsuarioRoles ur WITH(HOLDLOCK) JOIN dbo.RolPermisos rp WITH(HOLDLOCK) ON rp.RolId=ur.RolId JOIN dbo.Permisos p ON p.Id=rp.PermisoId WHERE ur.UsuarioId=@UsuarioId AND p.Codigo=N'Pedidos.Gestionar';
  SELECT @Propietario=UsuarioId,@EstadoActual=Estado,@Inicio=Inicio,@Actual=Version FROM dbo.ReservasMesa WITH(UPDLOCK,HOLDLOCK) WHERE Id=@Id;
  IF @Propietario IS NULL THROW 50004,N'No existe la reserva de mesa.',1;
  IF @Personal=0 AND @Propietario<>@UsuarioId
   THROW 50005,N'No tenés permiso para modificar esta reserva de mesa.',1;
  IF @Personal=0 AND (@Estado<>N'Cancelada' OR @Inicio<=DATEADD(HOUR,-6,SYSUTCDATETIME()))
   THROW 50001,N'Solo podés cancelar tus reservas antes de la hora de entrada.',1;
  IF @Estado NOT IN(N'Cancelada',N'Atendida',N'NoAsistio') OR @EstadoActual<>N'Confirmada' OR @Actual<>@Version
   THROW 50002,N'La reserva cambió. Actualizá antes de continuar.',1;
  IF @Estado IN(N'Atendida',N'NoAsistio') AND @Inicio>DATEADD(HOUR,-6,SYSUTCDATETIME())
   THROW 50001,N'Esperá la hora de entrada para registrar asistencia.',1;
  UPDATE dbo.ReservasMesa SET Estado=@Estado,MotivoCancelacion=@Motivo WHERE Id=@Id;
  INSERT dbo.Auditoria(UsuarioId,Accion,Entidad,EntidadId,Datos) VALUES(@UsuarioId,N'CambiarReservaMesa',N'ReservaMesa',@Id,@Estado+N': '+@Motivo);
  COMMIT;
  SELECT CAST(1 AS BIT);
 END TRY
 BEGIN CATCH
  IF @@TRANCOUNT>0 ROLLBACK;
  THROW;
 END CATCH;
END;
GO

CREATE OR ALTER TRIGGER dbo.tr_NotificarPago ON dbo.Pagos AFTER UPDATE AS
BEGIN
 SET NOCOUNT ON;
 INSERT dbo.Notificaciones(UsuarioId,Permiso,Tipo,EntidadId,Mensaje)
 SELECT u.Id,CASE WHEN i.ReservacionId IS NOT NULL THEN N'Reservaciones.Propias' ELSE N'Pedidos.Propios' END,
  CASE WHEN i.ReservacionId IS NOT NULL THEN N'Reservacion' ELSE N'Pedido' END,
  COALESCE(i.ReservacionId,i.PedidoId),N'Tu cuenta cambió. Consultá el saldo y los abonos registrados.'
 FROM inserted i JOIN deleted d ON d.Id=i.Id JOIN dbo.Usuarios u ON u.ClienteId=i.ClienteId
 WHERE (i.TotalAbonado<>d.TotalAbonado OR i.MontoTotal<>d.MontoTotal)
 AND COALESCE(i.ReservacionId,i.PedidoId) IS NOT NULL;
END;
GO
