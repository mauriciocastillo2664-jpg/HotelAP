SET ANSI_NULLS ON;
GO

SET QUOTED_IDENTIFIER ON;
GO
IF NOT EXISTS (SELECT 1 FROM dbo.MetodosPago WHERE Nombre=N'Pago simulado')
    INSERT INTO dbo.MetodosPago (Nombre, RequiereReferencia, Activo)
    VALUES (N'Pago simulado', 1, 1);
GO

CREATE OR ALTER PROCEDURE sp_RegistrarAbono
    @ReservacionId INT,
    @Monto DECIMAL(10,2),
    @MetodoPagoId INT,
    @Referencia NVARCHAR(100) = NULL,
    @UltimosDigitos CHAR(4) = NULL,
    @UsuarioId INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @Estado INT, @Anticipo DECIMAL(10,2), @PagoId INT;
    SELECT @Estado = EstadoReservacionId, @Anticipo = AnticipoRequerido FROM Reservaciones WHERE Id = @ReservacionId;
    SELECT @PagoId = Id FROM Pagos WHERE ReservacionId = @ReservacionId;

    IF @Estado IS NULL
        THROW 50004, 'La reservación no existe.', 1;
    IF @Estado NOT IN (1, 2, 3)                  -- PendientePago, Confirmada, EnCurso
        THROW 50001, 'No se pueden registrar abonos en una reservación cancelada o completada.', 1;
    IF @Monto <= 0
        THROW 50001, 'El monto debe ser mayor que cero.', 1;
    IF NOT EXISTS (SELECT 1 FROM MetodosPago WHERE Id = @MetodoPagoId AND Activo = 1)
        THROW 50001, 'Método de pago no válido.', 1;
    IF @Referencia IS NULL AND (SELECT RequiereReferencia FROM MetodosPago WHERE Id = @MetodoPagoId) = 1
        THROW 50001, 'Este método de pago requiere número de referencia.', 1;
    IF @Referencia IS NOT NULL AND EXISTS (SELECT 1 FROM Abonos WHERE Referencia = @Referencia)
        THROW 50002, 'Ya existe un abono con esa referencia.', 1;

    BEGIN TRANSACTION;
    BEGIN TRY
        -- bloquea la cuenta: si llegan dos abonos a la vez, el segundo espera y ve el saldo ya actualizado
        DECLARE @Bloqueo INT;
        SELECT @Bloqueo = Id FROM Pagos WITH (UPDLOCK, HOLDLOCK) WHERE Id = @PagoId;
        SELECT @Estado = EstadoReservacionId, @Anticipo = AnticipoRequerido
        FROM Reservaciones WITH (UPDLOCK, HOLDLOCK) WHERE Id = @ReservacionId;
        IF @Estado NOT IN (1, 2, 3)
            THROW 50001, 'La reservación ya no admite abonos.', 1;


        IF @Monto > dbo.fn_SaldoReservacion(@ReservacionId)
            THROW 50001, 'El abono es mayor que el saldo pendiente.', 1;

        INSERT INTO Abonos (PagoId, MetodoPagoId, Monto, Referencia, UltimosDigitosTarjeta, UsuarioId)
        VALUES (@PagoId, @MetodoPagoId, @Monto, @Referencia, @UltimosDigitos, @UsuarioId);

        EXEC sp_ActualizarPago @ReservacionId = @ReservacionId;

        -- política de anticipo (las reservas pendientes ya apartan la habitación, no hay traslape posible)
        IF @Estado = 1 AND (SELECT TotalAbonado FROM Pagos WHERE Id = @PagoId) >= @Anticipo
        BEGIN
            UPDATE Reservaciones SET EstadoReservacionId = 2 WHERE Id = @ReservacionId;   -- 2 = Confirmada

            INSERT INTO HistorialReservacion (ReservacionId, EstadoAnteriorId, EstadoNuevoId, UsuarioId, Motivo)
            VALUES (@ReservacionId, 1, 2, @UsuarioId, 'Anticipo cubierto');
        END

        INSERT INTO Auditoria (UsuarioId, Accion, Entidad, EntidadId, Datos)
        VALUES (@UsuarioId, 'RegistrarAbono', 'Reservacion', @ReservacionId, CAST(@Monto AS VARCHAR(20)));

        COMMIT;

        SELECT MontoTotal, TotalAbonado, Saldo FROM Pagos WHERE Id = @PagoId;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK;
        THROW;
    END CATCH
END
GO
