SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

USE HotelBD;
GO
CREATE OR ALTER PROCEDURE dbo.sp_GuardarAcompanantes
    @ReservacionId INT,
    @UsuarioId INT,
    @Version VARBINARY(8),
    @Acompanantes NVARCHAR(MAX)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    IF ISJSON(@Acompanantes) <> 1
        THROW 50001, 'La lista de acompañantes no es válida.', 1;
    DECLARE @Lista TABLE (Nombre NVARCHAR(200), Tipo INT, Documento NVARCHAR(30), Menor BIT);
    INSERT @Lista
    SELECT TRIM(NombreCompleto), TipoIdentificacionId, NULLIF(UPPER(TRIM(NumeroIdentificacion)), ''), EsMenor
    FROM OPENJSON(@Acompanantes) WITH (
        NombreCompleto NVARCHAR(200), TipoIdentificacionId INT,
        NumeroIdentificacion NVARCHAR(30), EsMenor BIT);
    IF EXISTS (SELECT 1 FROM @Lista WHERE LEN(Nombre) < 3 OR Nombre IS NULL OR Menor IS NULL
        OR (Menor = 0 AND (Tipo IS NULL OR Documento IS NULL))
        OR (Tipo IS NULL AND Documento IS NOT NULL) OR (Tipo IS NOT NULL AND Documento IS NULL))
        THROW 50001, 'Revise nombres y documentos. Cada adulto debe tener identificación.', 1;
    IF EXISTS (SELECT 1 FROM @Lista WHERE Tipo IS NOT NULL GROUP BY Tipo, Documento HAVING COUNT(*) > 1)
        THROW 50001, 'No puede repetir un documento en la reservación.', 1;

    BEGIN TRY
        BEGIN TRANSACTION;
        DECLARE @Cuenta INT, @Cliente INT, @Adultos INT, @Ninos INT, @Estado INT, @Actual BINARY(8), @Fin DATE;
        SELECT @Cuenta = Id FROM dbo.Pagos WITH (UPDLOCK, HOLDLOCK) WHERE ReservacionId = @ReservacionId;
        SELECT @Cliente = ClienteId, @Adultos = CantidadAdultos, @Ninos = CantidadNinos,
            @Estado = EstadoReservacionId, @Actual = RowVersion, @Fin = FechaFin
        FROM dbo.Reservaciones WITH (UPDLOCK, HOLDLOCK) WHERE Id = @ReservacionId;
        IF @Cliente IS NULL
            THROW 50004, 'La reservación no existe.', 1;
        IF NOT EXISTS (
            SELECT 1 FROM dbo.Usuarios u JOIN dbo.EstadosUsuario e ON e.Id = u.EstadoUsuarioId
            JOIN dbo.UsuarioRoles ur ON ur.UsuarioId = u.Id
            JOIN dbo.RolPermisos rp ON rp.RolId = ur.RolId JOIN dbo.Permisos p ON p.Id = rp.PermisoId
            WHERE u.Id = @UsuarioId AND e.PermiteAcceso = 1
                AND (p.Codigo IN ('Reservaciones.Modificar', 'Estadias.CheckIn')
                    OR (p.Codigo = 'Reservaciones.Propias' AND u.ClienteId = @Cliente)))
            THROW 50005, 'No tiene permiso para modificar los huéspedes de esta reservación.', 1;
        IF @Version IS NULL OR @Actual <> @Version
            THROW 50002, 'La reservación cambió. Recargue sus datos antes de guardar.', 1;
        IF @Estado NOT IN (1, 2) OR @Fin <= CONVERT(DATE, DATEADD(HOUR, -6, SYSUTCDATETIME()))
            THROW 50002, 'Solo se registran acompañantes antes de la entrada y dentro de las fechas vigentes.', 1;
        IF (SELECT COUNT(*) FROM @Lista WHERE Menor = 0) <> @Adultos - 1
            OR (SELECT COUNT(*) FROM @Lista WHERE Menor = 1) <> @Ninos
            THROW 50001, 'La lista debe coincidir con los adultos y niños de la reservación.', 1;
        IF EXISTS (SELECT 1 FROM @Lista l LEFT JOIN dbo.TiposIdentificacion t ON t.Id = l.Tipo AND t.Activo = 1
            WHERE l.Tipo IS NOT NULL AND t.Id IS NULL)
            THROW 50001, 'Uno de los tipos de identificación ya no está disponible.', 1;
        IF EXISTS (SELECT 1 FROM @Lista l JOIN dbo.Clientes c ON c.Id = @Cliente
            WHERE l.Tipo = c.TipoIdentificacionId AND l.Documento = UPPER(TRIM(c.NumeroIdentificacion)))
            THROW 50001, 'El documento del titular no puede repetirse en los acompañantes.', 1;
        IF (SELECT COUNT(*) FROM dbo.HuespedesReservacion WHERE ReservacionId = @ReservacionId AND EsTitular = 1) <> 1
            THROW 50001, 'La reservación debe tener un único titular antes de registrar acompañantes.', 1;

        DELETE dbo.HuespedesReservacion WHERE ReservacionId = @ReservacionId AND EsTitular = 0;
        -- El titular se actualiza desde su expediente; nunca desde el cuerpo enviado por el cliente.
        UPDATE h SET NombreCompleto = c.Nombres + ' ' + c.Apellidos,
            TipoIdentificacionId = c.TipoIdentificacionId, NumeroIdentificacion = c.NumeroIdentificacion, EsMenor = 0
        FROM dbo.HuespedesReservacion h JOIN dbo.Clientes c ON c.Id = @Cliente
        WHERE h.ReservacionId = @ReservacionId AND h.EsTitular = 1;
        INSERT dbo.HuespedesReservacion (ReservacionId, NombreCompleto, TipoIdentificacionId, NumeroIdentificacion, EsMenor, EsTitular)
        SELECT @ReservacionId, Nombre, Tipo, Documento, Menor, 0 FROM @Lista;
        -- Invalida formularios anteriores, incluso cuando solo cambian los acompañantes.
        UPDATE dbo.Reservaciones SET Observaciones = Observaciones WHERE Id = @ReservacionId;
        INSERT dbo.HistorialReservacion (ReservacionId, EstadoAnteriorId, EstadoNuevoId, UsuarioId, Motivo)
        VALUES (@ReservacionId, @Estado, @Estado, @UsuarioId, N'Registro de huéspedes actualizado');
        INSERT dbo.Auditoria (UsuarioId, Accion, Entidad, EntidadId, Datos, FechaUtc, Resultado)
        VALUES (@UsuarioId, N'GuardarAcompanantes', N'Reservacion', @ReservacionId,
            N'Lista de huéspedes actualizada; sin documentos personales en la bitácora.', SYSUTCDATETIME(), N'Exito');
        COMMIT;
        SELECT RowVersion FROM dbo.Reservaciones WHERE Id = @ReservacionId;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK;
        THROW;
    END CATCH;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_CheckIn
    @ReservacionId INT,
    @UsuarioId INT,
    @AutorizarAnticipado BIT = 0,
    @IdentidadVerificada BIT = 0,
    @VersionHuespedes VARBINARY(8) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @Estado INT, @Inicio DATE, @Fin DATE, @Hoy DATE = CAST(GETDATE() AS DATE);
    SELECT @Estado = EstadoReservacionId, @Inicio = FechaInicio, @Fin = FechaFin FROM Reservaciones WHERE Id = @ReservacionId;

    IF @Estado IS NULL
        THROW 50004, 'La reservación no existe.', 1;
    IF @Estado IN (4, 5)
        THROW 50001, 'No se puede hacer check-in de una reservación completada o cancelada.', 1;
    IF @Estado = 3
        THROW 50002, 'La reservación ya tiene check-in.', 1;
    IF @Estado = 1
        THROW 50001, 'La reservación no está confirmada: falta el anticipo.', 1;
    IF @Hoy < @Inicio OR @Hoy >= @Fin
        THROW 50001, 'El check-in solo se puede hacer dentro de las fechas de la reservación.', 1;

    DECLARE @HoraCheckIn TIME = CAST(dbo.fn_Parametro('HoraCheckIn') AS TIME);
    IF @Hoy = @Inicio AND CAST(GETDATE() AS TIME) < @HoraCheckIn AND @AutorizarAnticipado = 0
    BEGIN
        DECLARE @MsgHora NVARCHAR(200) = 'El check-in es a partir de las ' + LEFT(CAST(@HoraCheckIn AS VARCHAR), 5)
                                       + '. Un supervisor puede autorizar un check-in anticipado.';
        THROW 50001, @MsgHora, 1;
    END

    IF EXISTS (SELECT 1 FROM ReservacionHabitaciones rh INNER JOIN Habitaciones h ON h.Id = rh.HabitacionId
               WHERE rh.ReservacionId = @ReservacionId AND h.EstadoHabitacionId NOT IN (1, 2))  -- Disponible o Reservada
        THROW 50002, 'La habitación todavía no está lista (ocupada, en limpieza o fuera de servicio).', 1;

    BEGIN TRANSACTION;
    BEGIN TRY
        DECLARE @CuentaBloqueada INT;
        SELECT @CuentaBloqueada = Id FROM dbo.Pagos WITH (UPDLOCK, HOLDLOCK)
        WHERE ReservacionId = @ReservacionId;
        SELECT @Estado = EstadoReservacionId FROM dbo.Reservaciones WITH (UPDLOCK, HOLDLOCK)
        WHERE Id = @ReservacionId;
        IF @Estado <> 2 OR EXISTS (SELECT 1 FROM dbo.Estadias WHERE ReservacionId = @ReservacionId)
            THROW 50002, 'La reserva cambió o ya tiene una llegada registrada. Actualice los datos.', 1;

        IF @IdentidadVerificada = 0
            THROW 50001, 'Recepción debe verificar la identidad de los huéspedes antes de registrar la entrada.', 1;
        DECLARE @VersionActual VARBINARY(8);
        SELECT @VersionActual = RowVersion FROM dbo.Reservaciones WHERE Id = @ReservacionId;
        IF @VersionHuespedes IS NULL OR @VersionHuespedes <> @VersionActual
            THROW 50002, 'La lista o la reservación cambió. Revise las identidades de nuevo antes de registrar la entrada.', 1;
        DECLARE @AdultosRegistrados INT, @NinosRegistrados INT, @Titulares INT;
        SELECT @AdultosRegistrados = SUM(CASE WHEN EsMenor = 0 THEN 1 ELSE 0 END),
            @NinosRegistrados = SUM(CASE WHEN EsMenor = 1 THEN 1 ELSE 0 END),
            @Titulares = SUM(CASE WHEN EsTitular = 1 AND EsMenor = 0 THEN 1 ELSE 0 END)
        FROM dbo.HuespedesReservacion WITH (HOLDLOCK) WHERE ReservacionId = @ReservacionId;
        IF NOT EXISTS (SELECT 1 FROM dbo.Reservaciones WHERE Id = @ReservacionId
            AND CantidadAdultos = ISNULL(@AdultosRegistrados, 0)
            AND CantidadNinos = ISNULL(@NinosRegistrados, 0)) OR ISNULL(@Titulares, 0) <> 1
            THROW 50001, 'Complete la lista de adultos y niños antes de registrar la entrada.', 1;
        IF EXISTS (SELECT 1 FROM dbo.HuespedesReservacion WHERE ReservacionId = @ReservacionId
            AND (LEN(TRIM(NombreCompleto)) < 3 OR (EsMenor = 0 AND (TipoIdentificacionId IS NULL
                OR NULLIF(TRIM(NumeroIdentificacion), '') IS NULL))))
            THROW 50001, 'Cada huésped debe tener nombre y cada adulto un documento de identidad.', 1;
        IF EXISTS (SELECT 1 FROM dbo.HuespedesReservacion WHERE ReservacionId = @ReservacionId
            AND TipoIdentificacionId IS NOT NULL GROUP BY TipoIdentificacionId, UPPER(TRIM(NumeroIdentificacion)) HAVING COUNT(*) > 1)
            THROW 50001, 'Hay documentos repetidos en la lista de huéspedes.', 1;

        EXEC sp_set_session_context N'UsuarioId', @UsuarioId;   -- para la bitácora de la habitación
        EXEC sp_set_session_context N'Motivo', N'Check-in';

        INSERT INTO Estadias (ReservacionId, CheckInReal, UsuarioCheckInId, CodigoAcceso)
        VALUES (@ReservacionId, GETDATE(), @UsuarioId,
                RIGHT('000000' + CAST(ABS(CHECKSUM(NEWID())) % 1000000 AS VARCHAR), 6));  -- código de 6 dígitos

        UPDATE Reservaciones SET EstadoReservacionId = 3 WHERE Id = @ReservacionId;   -- 3 = EnCurso

        UPDATE Habitaciones SET EstadoHabitacionId = 3                               -- 3 = Ocupada
        WHERE Id IN (SELECT HabitacionId FROM ReservacionHabitaciones WHERE ReservacionId = @ReservacionId);

        INSERT INTO HistorialReservacion (ReservacionId, EstadoAnteriorId, EstadoNuevoId, UsuarioId, Motivo)
        VALUES (@ReservacionId, 2, 3, @UsuarioId, 'Check-in');

        EXEC sp_set_session_context N'Motivo', NULL;

        INSERT INTO Auditoria (UsuarioId, Accion, Entidad, EntidadId, Datos)
        VALUES (@UsuarioId, 'CheckIn', 'Reservacion', @ReservacionId,
                CASE WHEN @Hoy = @Inicio AND CAST(GETDATE() AS TIME) < @HoraCheckIn
                     THEN N'Identidad de huéspedes verificada. Check-in anticipado autorizado'
                     ELSE N'Identidad de huéspedes verificada' END);
        COMMIT;

        SELECT CodigoAcceso FROM Estadias WHERE ReservacionId = @ReservacionId;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK;
        THROW;
    END CATCH
END
GO
