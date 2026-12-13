SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

USE HotelBD;
GO
CREATE OR ALTER PROCEDURE dbo.sp_ProcesarAusencias
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    -- Medianoche de Costa Rica, independiente de la zona horaria de Windows.
    DECLARE @Hoy DATE = CONVERT(DATE, DATEADD(HOUR, -6, SYSUTCDATETIME()));
    DECLARE @Id INT, @Estado INT, @Cuenta INT, @Procesadas INT = 0;
    DECLARE @Motivo NVARCHAR(300) = N'Ausencia: no se registró la llegada durante el día de entrada. Sin devolución automática.';
    DECLARE pendientes CURSOR LOCAL FAST_FORWARD FOR
        SELECT TOP (100) Id FROM dbo.Reservaciones
        WHERE EstadoReservacionId IN (1, 2) AND FechaInicio < @Hoy
            AND NOT EXISTS (SELECT 1 FROM dbo.Estadias e WHERE e.ReservacionId = Reservaciones.Id)
            AND NOT EXISTS (SELECT 1 FROM dbo.Facturas f WHERE f.ReservacionId = Reservaciones.Id)
        ORDER BY Id;
    OPEN pendientes;
    FETCH NEXT FROM pendientes INTO @Id;
    WHILE @@FETCH_STATUS = 0
    BEGIN
        BEGIN TRY
            BEGIN TRANSACTION;
            -- El mismo orden que los pagos y el check-in: cuenta, luego reserva.
            SELECT @Cuenta = Id FROM dbo.Pagos WITH (UPDLOCK, HOLDLOCK)
            WHERE ReservacionId = @Id;
            SET @Estado = NULL;
            SELECT @Estado = EstadoReservacionId FROM dbo.Reservaciones WITH (UPDLOCK, HOLDLOCK)
            WHERE Id = @Id AND FechaInicio < @Hoy AND EstadoReservacionId IN (1, 2);
            IF @Estado IS NOT NULL
                AND NOT EXISTS (SELECT 1 FROM dbo.Estadias WITH (HOLDLOCK) WHERE ReservacionId = @Id)
                AND NOT EXISTS (SELECT 1 FROM dbo.Facturas WHERE ReservacionId = @Id)
            BEGIN
                -- Reutiliza Cancelada para que todos los clientes existentes liberen el cupo.
                UPDATE dbo.Reservaciones SET EstadoReservacionId = 5, MotivoCancelacion = @Motivo
                WHERE Id = @Id;
                -- Conserva cada abono y su estado. No ejecuta reembolsos ni cargos adicionales.
                EXEC dbo.sp_ActualizarPago @ReservacionId = @Id;
                INSERT INTO dbo.HistorialReservacion (ReservacionId, EstadoAnteriorId, EstadoNuevoId, Motivo)
                VALUES (@Id, @Estado, 5, @Motivo);
                INSERT INTO dbo.Auditoria (Accion, Entidad, EntidadId, Datos)
                VALUES (N'RegistrarAusencia', N'Reservacion', @Id, @Motivo);
                SET @Procesadas += 1;
            END;
            COMMIT;
        END TRY
        BEGIN CATCH
            IF @@TRANCOUNT > 0 ROLLBACK;
            THROW;
        END CATCH;
        FETCH NEXT FROM pendientes INTO @Id;
    END;
    CLOSE pendientes;
    DEALLOCATE pendientes;
    SELECT @Procesadas;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_CheckIn
    @ReservacionId INT,
    @UsuarioId INT,
    @AutorizarAnticipado BIT = 0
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
                CASE WHEN @Hoy = @Inicio AND CAST(GETDATE() AS TIME) < @HoraCheckIn THEN 'Check-in anticipado autorizado' END);
        COMMIT;

        SELECT CodigoAcceso FROM Estadias WHERE ReservacionId = @ReservacionId;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK;
        THROW;
    END CATCH
END
GO
