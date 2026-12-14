SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

USE HotelBD;
GO
IF COL_LENGTH(N'dbo.Reservaciones', N'TodoIncluido') IS NULL
    ALTER TABLE dbo.Reservaciones ADD TodoIncluido BIT NOT NULL DEFAULT 0;
GO
IF COL_LENGTH(N'dbo.Reservaciones', N'TarifaTodoIncluidoAdulto') IS NULL
    ALTER TABLE dbo.Reservaciones ADD TarifaTodoIncluidoAdulto DECIMAL(10,2) NOT NULL DEFAULT 0;
GO
IF COL_LENGTH(N'dbo.Reservaciones', N'TarifaTodoIncluidoNino') IS NULL
    ALTER TABLE dbo.Reservaciones ADD TarifaTodoIncluidoNino DECIMAL(10,2) NOT NULL DEFAULT 0;
GO
IF COL_LENGTH(N'dbo.Reservaciones', N'MontoTodoIncluido') IS NULL
    ALTER TABLE dbo.Reservaciones ADD MontoTodoIncluido DECIMAL(10,2) NOT NULL DEFAULT 0;
GO
IF COL_LENGTH(N'dbo.PedidosRestaurante', N'TodoIncluido') IS NULL
    ALTER TABLE dbo.PedidosRestaurante ADD TodoIncluido BIT NOT NULL DEFAULT 0;
GO
IF NOT EXISTS (SELECT 1 FROM dbo.Parametros WHERE Clave = N'TodoIncluidoAdultoPorNoche')
    INSERT dbo.Parametros (Clave, Valor, TipoDato, Descripcion) VALUES (N'TodoIncluidoAdultoPorNoche', N'35000.00', 'Decimal', N'Todo incluido por adulto y noche, antes de impuestos.');
GO
IF NOT EXISTS (SELECT 1 FROM dbo.Parametros WHERE Clave = N'TodoIncluidoNinoPorNoche')
    INSERT dbo.Parametros (Clave, Valor, TipoDato, Descripcion) VALUES (N'TodoIncluidoNinoPorNoche', N'17500.00', 'Decimal', N'Todo incluido por niño y noche, antes de impuestos.');
GO

CREATE OR ALTER PROCEDURE dbo.sp_CrearReservacion
    @ClienteId INT,
    @HabitacionId INT,
    @Inicio DATE,
    @Fin DATE,
    @Adultos INT,
    @Ninos INT = 0,
    @CodigoDescuento NVARCHAR(20) = NULL,       -- código promocional opcional
    @Observaciones NVARCHAR(300) = NULL,
    @UsuarioId INT = NULL,
    @TodoIncluido BIT = 0,
    @TarifaAdultoEsperada DECIMAL(10,2) = NULL,
    @TarifaNinoEsperada DECIMAL(10,2) = NULL,
    @Adicionales NVARCHAR(MAX) = NULL,
    @TotalEsperado DECIMAL(19,2) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    -- validaciones
    IF @Inicio >= @Fin
        THROW 50001, 'La fecha de entrada debe ser menor que la de salida.', 1;
    IF @Inicio < CAST(GETDATE() AS DATE)
        THROW 50001, 'No se puede reservar en fechas pasadas.', 1;
    IF DATEDIFF(DAY, @Inicio, @Fin) > CAST(dbo.fn_Parametro('MaxNochesPorReserva') AS INT)
        THROW 50001, 'La reservación supera el máximo de noches permitido.', 1;
    IF NOT EXISTS (SELECT 1 FROM Clientes c INNER JOIN EstadosUsuario e ON e.Id = c.EstadoUsuarioId
                   WHERE c.Id = @ClienteId AND e.PermiteAcceso = 1)
        THROW 50001, 'El cliente no existe o no está activo.', 1;

    DECLARE @Cuartos TABLE (Id INT PRIMARY KEY, Costo DECIMAL(19,2));
    INSERT @Cuartos (Id) VALUES (@HabitacionId);
    IF @Adicionales IS NOT NULL
    BEGIN
        IF ISJSON(@Adicionales) <> 1
            THROW 50001, 'La lista de habitaciones no es válida.', 1;
        INSERT @Cuartos (Id) SELECT CONVERT(INT, [value]) FROM OPENJSON(@Adicionales);
    END;

    -- el código promocional tiene prioridad sobre el descuento fijo del cliente
    DECLARE @DescuentoId INT;
    IF @CodigoDescuento IS NOT NULL
    BEGIN
        SET @DescuentoId = dbo.fn_DescuentoValido(@CodigoDescuento, 'Hospedaje');
        IF @DescuentoId IS NULL
            THROW 50001, 'El código de descuento no existe, está vencido o no aplica a hospedaje.', 1;
    END
    ELSE
        SELECT @DescuentoId = DescuentoId FROM Clientes WHERE Id = @ClienteId;

    BEGIN TRANSACTION;
    BEGIN TRY
        DECLARE @Cantidad INT = (SELECT COUNT(*) FROM @Cuartos);
        IF @Cantidad = 0 OR @Adultos < @Cantidad OR @Ninos < 0
            THROW 50001, 'Se necesita al menos un adulto por habitación.', 1;
        IF @Adultos % @Cantidad <> 0 OR @Ninos % @Cantidad <> 0
            THROW 50001, 'Distribuya los adultos y niños por igual entre las habitaciones.', 1;

        DECLARE @PorCuarto INT = (@Adultos + @Ninos) / @Cantidad;
        DECLARE @Bloqueo INT;
        SELECT @Bloqueo = h.Id
        FROM dbo.Habitaciones h WITH (UPDLOCK, HOLDLOCK)
        JOIN @Cuartos c ON c.Id = h.Id
        ORDER BY h.Id;

        IF EXISTS (
            SELECT 1 FROM @Cuartos c
            WHERE dbo.fn_HabitacionDisponible(c.Id, @Inicio, @Fin, NULL) = 0
        )
            THROW 50002, 'Una habitación no está disponible en esas fechas.', 1;

        UPDATE c SET Costo = dbo.fn_CostoHospedaje(t.Id, @Inicio, @Fin, @PorCuarto)
        FROM @Cuartos c
        JOIN dbo.Habitaciones h ON h.Id = c.Id
        JOIN dbo.TiposHabitacion t WITH (HOLDLOCK) ON t.Id = h.TipoHabitacionId
        WHERE h.Activo = 1 AND t.Activo = 1 AND t.CapacidadAdultos >= @Adultos / @Cantidad
            AND t.CapacidadAdultos + t.CapacidadNinos >= @PorCuarto;
        IF EXISTS (SELECT 1 FROM @Cuartos WHERE Costo IS NULL)
            THROW 50001, 'Revise la capacidad y el estado de cada habitación.', 1;

        DECLARE @TarifaAdulto DECIMAL(10,2) = 0, @TarifaNino DECIMAL(10,2) = 0;
        DECLARE @CostoTI DECIMAL(19,2) = 0;
        IF @TodoIncluido = 1
        BEGIN
            SELECT @TarifaAdulto = TRY_CONVERT(DECIMAL(10,2), Valor)
            FROM dbo.Parametros WITH (HOLDLOCK) WHERE Clave = N'TodoIncluidoAdultoPorNoche';
            SELECT @TarifaNino = TRY_CONVERT(DECIMAL(10,2), Valor)
            FROM dbo.Parametros WITH (HOLDLOCK) WHERE Clave = N'TodoIncluidoNinoPorNoche';
            IF @TarifaAdulto IS NULL OR @TarifaNino IS NULL OR @TarifaAdulto <= 0 OR @TarifaNino <= 0
                THROW 50001, 'El plan todo incluido no tiene tarifas válidas.', 1;
            IF @TarifaAdultoEsperada IS NULL OR @TarifaNinoEsperada IS NULL
                OR @TarifaAdultoEsperada <> @TarifaAdulto OR @TarifaNinoEsperada <> @TarifaNino
                THROW 50006, 'Las tarifas del plan cambiaron. Actualice los precios antes de reservar.', 1;
            SET @CostoTI = DATEDIFF(DAY, @Inicio, @Fin) * (@Adultos * @TarifaAdulto + @Ninos * @TarifaNino);
        END;
        DECLARE @Subtotal DECIMAL(19,2) = (SELECT SUM(Costo) FROM @Cuartos) + @CostoTI;
        DECLARE @Descuento DECIMAL(19,2) = dbo.fn_MontoDescuento(@DescuentoId, @Subtotal - @CostoTI, 'Hospedaje');
        DECLARE @Impuestos DECIMAL(19,2) = ROUND((@Subtotal - @Descuento) * CAST(dbo.fn_Parametro('IVA') AS DECIMAL(10,2)) / 100, 2);
        DECLARE @Total DECIMAL(19,2) = @Subtotal - @Descuento + @Impuestos;
        IF @TotalEsperado IS NOT NULL AND @Total <> @TotalEsperado
            THROW 50006, 'El precio cambió. Actualice la cotización.', 1;
        IF @Total > 99999999.99
            THROW 50001, 'El importe de la reserva supera el máximo permitido.', 1;
        DECLARE @Anticipo DECIMAL(19,2) = ROUND(@Total * CAST(dbo.fn_Parametro('PorcentajeAnticipo') AS DECIMAL(10,2)) / 100, 2);

        -- código único: HOT-AAAA-MM-00001
        DECLARE @Codigo NVARCHAR(25) = dbo.fn_Parametro('PrefijoReservacion') + '-' + FORMAT(GETDATE(), 'yyyy-MM') + '-'
                                     + RIGHT('00000' + CAST(NEXT VALUE FOR SeqReservacion AS VARCHAR), 5);
        DECLARE @Id INT;

        INSERT INTO Reservaciones (Codigo, ClienteId, FechaInicio, FechaFin, CantidadAdultos, CantidadNinos, EstadoReservacionId,
                                   DescuentoId, Subtotal, Descuento, Impuestos, Total, AnticipoRequerido, Observaciones, UsuarioCreacionId, TodoIncluido, TarifaTodoIncluidoAdulto, TarifaTodoIncluidoNino, MontoTodoIncluido)
        VALUES (@Codigo, @ClienteId, @Inicio, @Fin, @Adultos, @Ninos, 1,   -- 1 = PendientePago
                CASE WHEN @Descuento > 0 THEN @DescuentoId END, @Subtotal, @Descuento, @Impuestos, @Total, @Anticipo, @Observaciones, @UsuarioId, @TodoIncluido, @TarifaAdulto, @TarifaNino, @CostoTI);
        SET @Id = SCOPE_IDENTITY();

        INSERT INTO ReservacionHabitaciones (ReservacionId, HabitacionId, FechaInicio, FechaFin, Subtotal)
        SELECT @Id, Id, @Inicio, @Fin, Costo FROM @Cuartos ORDER BY CASE WHEN Id = @HabitacionId THEN 0 ELSE 1 END, Id;

        -- el titular queda como primer huésped
        INSERT INTO HuespedesReservacion (ReservacionId, NombreCompleto, TipoIdentificacionId, NumeroIdentificacion, EsTitular)
        SELECT @Id, Nombres + ' ' + Apellidos, TipoIdentificacionId, NumeroIdentificacion, 1 FROM Clientes WHERE Id = @ClienteId;

        -- se abre la cuenta de la reservación, todavía sin abonos
        INSERT INTO Pagos (ClienteId, ReservacionId, MontoTotal) VALUES (@ClienteId, @Id, @Total);

        INSERT INTO HistorialReservacion (ReservacionId, EstadoAnteriorId, EstadoNuevoId, UsuarioId, Motivo)
        VALUES (@Id, NULL, 1, @UsuarioId, 'Reservación creada');

        INSERT INTO Auditoria (UsuarioId, Accion, Entidad, EntidadId, Datos)
        VALUES (@UsuarioId, 'CrearReservacion', 'Reservacion', @Id, @Codigo);

        COMMIT;
        SELECT @Id AS ReservacionId, @Codigo AS Codigo, @Total AS Total, @Anticipo AS AnticipoRequerido;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK;
        THROW;
    END CATCH
END
GO

CREATE OR ALTER PROCEDURE dbo.sp_ModificarReservacion
    @ReservacionId INT,
    @Inicio DATE,
    @Fin DATE,
    @Adultos INT,
    @Ninos INT = 0,
    @UsuarioId INT = NULL,
    @ClienteId INT = NULL                        -- si lo pide un huésped: solo su propia reserva
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @Estado INT, @Dueno INT, @DescuentoId INT;
    SELECT @Estado = EstadoReservacionId, @Dueno = ClienteId, @DescuentoId = DescuentoId
    FROM Reservaciones WHERE Id = @ReservacionId;

    IF @Estado IS NULL
        THROW 50004, 'La reservación no existe.', 1;
    IF @ClienteId IS NOT NULL AND @ClienteId <> @Dueno
        THROW 50001, 'No puede modificar reservaciones de otro cliente.', 1;
    IF @Estado NOT IN (1, 2)
        THROW 50001, 'Solo se pueden modificar reservaciones pendientes o confirmadas.', 1;
    IF @Inicio >= @Fin
        THROW 50001, 'La fecha de entrada debe ser menor que la de salida.', 1;
    IF @Inicio < CAST(GETDATE() AS DATE)
        THROW 50001, 'No se puede reservar en fechas pasadas.', 1;
    IF DATEDIFF(DAY, @Inicio, @Fin) > CAST(dbo.fn_Parametro('MaxNochesPorReserva') AS INT)
        THROW 50001, 'La reservación supera el máximo de noches permitido.', 1;

    DECLARE @Cuartos TABLE (Id INT PRIMARY KEY, Costo DECIMAL(19,2));
    INSERT @Cuartos (Id)
    SELECT HabitacionId FROM dbo.ReservacionHabitaciones WHERE ReservacionId = @ReservacionId;

    -- conserva el descuento que ya tenía; si no tenía, usa el del cliente
    IF @DescuentoId IS NULL
        SELECT @DescuentoId = DescuentoId FROM Clientes WHERE Id = @Dueno;

    BEGIN TRANSACTION;
    BEGIN TRY
        IF NOT EXISTS (
            SELECT 1 FROM dbo.Reservaciones WITH (UPDLOCK, HOLDLOCK)
            WHERE Id = @ReservacionId AND EstadoReservacionId IN (1, 2)
                AND EstadoReservacionId = @Estado AND ClienteId = @Dueno
        )
            THROW 50002, 'El estado de la reserva cambió. Actualice antes de modificar.', 1;

        DECLARE @Cantidad INT = (SELECT COUNT(*) FROM @Cuartos);
        IF @Cantidad = 0 OR @Adultos < @Cantidad OR @Ninos < 0
            THROW 50001, 'Se necesita al menos un adulto por habitación.', 1;
        IF @Adultos % @Cantidad <> 0 OR @Ninos % @Cantidad <> 0
            THROW 50001, 'Distribuya los adultos y niños por igual entre las habitaciones.', 1;

        DECLARE @PorCuarto INT = (@Adultos + @Ninos) / @Cantidad;
        DECLARE @Bloqueo INT;
        SELECT @Bloqueo = h.Id
        FROM dbo.Habitaciones h WITH (UPDLOCK, HOLDLOCK)
        JOIN @Cuartos c ON c.Id = h.Id
        ORDER BY h.Id;

        IF EXISTS (
            SELECT 1 FROM @Cuartos c
            WHERE dbo.fn_HabitacionDisponible(c.Id, @Inicio, @Fin, @ReservacionId) = 0
        )
            THROW 50002, 'Una habitación no está disponible en esas fechas.', 1;

        UPDATE c SET Costo = dbo.fn_CostoHospedaje(t.Id, @Inicio, @Fin, @PorCuarto)
        FROM @Cuartos c
        JOIN dbo.Habitaciones h ON h.Id = c.Id
        JOIN dbo.TiposHabitacion t WITH (HOLDLOCK) ON t.Id = h.TipoHabitacionId
        WHERE h.Activo = 1 AND t.Activo = 1 AND t.CapacidadAdultos >= @Adultos / @Cantidad
            AND t.CapacidadAdultos + t.CapacidadNinos >= @PorCuarto;
        IF EXISTS (SELECT 1 FROM @Cuartos WHERE Costo IS NULL)
            THROW 50001, 'Revise la capacidad y el estado de cada habitación.', 1;

        DECLARE @CostoTI DECIMAL(19,2) = 0;
        SELECT @CostoTI = CASE WHEN TodoIncluido = 1 THEN DATEDIFF(DAY, @Inicio, @Fin)
            * (@Adultos * TarifaTodoIncluidoAdulto + @Ninos * TarifaTodoIncluidoNino) ELSE 0 END
        FROM dbo.Reservaciones WHERE Id = @ReservacionId;
        DECLARE @Subtotal DECIMAL(19,2) = (SELECT SUM(Costo) FROM @Cuartos) + @CostoTI;
        DECLARE @Descuento DECIMAL(19,2) = dbo.fn_MontoDescuento(@DescuentoId, @Subtotal - @CostoTI, 'Hospedaje');
        DECLARE @Impuestos DECIMAL(19,2) = ROUND((@Subtotal - @Descuento) * CAST(dbo.fn_Parametro('IVA') AS DECIMAL(10,2)) / 100, 2);
        DECLARE @Total DECIMAL(19,2) = @Subtotal - @Descuento + @Impuestos;
        IF @Total > 99999999.99
            THROW 50001, 'El importe de la reserva supera el máximo permitido.', 1;
        DECLARE @Anticipo DECIMAL(19,2) = ROUND(@Total * CAST(dbo.fn_Parametro('PorcentajeAnticipo') AS DECIMAL(10,2)) / 100, 2);
        DECLARE @Abonado DECIMAL(10,2) = (SELECT TotalAbonado FROM Pagos WHERE ReservacionId = @ReservacionId);

        IF @Abonado > @Total
            THROW 50001, 'Lo abonado supera el nuevo total. Reverse un abono antes de modificar.', 1;

        -- el estado depende de si lo abonado cubre el NUEVO anticipo
        DECLARE @NuevoEstado INT = CASE WHEN @Abonado >= @Anticipo THEN 2 ELSE 1 END;

        UPDATE Reservaciones
        SET FechaInicio = @Inicio, FechaFin = @Fin, CantidadAdultos = @Adultos, CantidadNinos = @Ninos,
            DescuentoId = CASE WHEN @Descuento > 0 THEN @DescuentoId END,
            Subtotal = @Subtotal, MontoTodoIncluido = @CostoTI, Descuento = @Descuento, Impuestos = @Impuestos, Total = @Total,
            AnticipoRequerido = @Anticipo, EstadoReservacionId = @NuevoEstado
        WHERE Id = @ReservacionId;

        UPDATE rh SET FechaInicio = @Inicio, FechaFin = @Fin, Subtotal = c.Costo
        FROM dbo.ReservacionHabitaciones rh
        JOIN @Cuartos c ON c.Id = rh.HabitacionId
        WHERE rh.ReservacionId = @ReservacionId;

        EXEC sp_ActualizarPago @ReservacionId = @ReservacionId;

        INSERT INTO HistorialReservacion (ReservacionId, EstadoAnteriorId, EstadoNuevoId, UsuarioId, Motivo)
        VALUES (@ReservacionId, @Estado, @NuevoEstado, @UsuarioId,
                'Modificada: ' + CONVERT(VARCHAR(10), @Inicio, 23) + ' a ' + CONVERT(VARCHAR(10), @Fin, 23)
                + ', ' + CAST(@Adultos AS VARCHAR) + ' adultos y ' + CAST(@Ninos AS VARCHAR) + ' niños');

        INSERT INTO Auditoria (UsuarioId, Accion, Entidad, EntidadId, Datos)
        VALUES (@UsuarioId, 'ModificarReservacion', 'Reservacion', @ReservacionId, CAST(@Total AS VARCHAR(20)));
        COMMIT;

        SELECT r.Id AS ReservacionId, er.Nombre AS Estado, r.Total, r.AnticipoRequerido, p.TotalAbonado, p.Saldo
        FROM Reservaciones r
        INNER JOIN EstadosReservacion er ON er.Id = r.EstadoReservacionId
        INNER JOIN Pagos p ON p.ReservacionId = r.Id
        WHERE r.Id = @ReservacionId;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK;
        THROW;
    END CATCH
END
GO

CREATE OR ALTER PROCEDURE dbo.sp_CheckOut
    @ReservacionId INT,
    @UsuarioId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @FechaFin DATE, @Subtotal DECIMAL(10,2);
    SELECT @FechaFin = FechaFin, @Subtotal = Subtotal FROM Reservaciones
    WHERE Id = @ReservacionId AND EstadoReservacionId = 3;

    IF @FechaFin IS NULL
        THROW 50001, 'No se puede hacer check-out: la reservación no está En Curso (no tiene check-in).', 1;

    -- todos los pedidos cargados a la habitación deben estar entregados o cancelados
    IF EXISTS (SELECT 1 FROM PedidosRestaurante p INNER JOIN EstadosPedido e ON e.Id = p.EstadoPedidoId
               WHERE p.ReservacionId = @ReservacionId AND p.CargoAHabitacion = 1 AND e.EsFinal = 0)
        THROW 50001, 'El huésped tiene pedidos cargados a la habitación sin entregar o cancelar.', 1;

    -- late check-out: después de la hora límite se cobra un % de una noche (una sola vez)
    DECLARE @Ahora DATETIME = GETDATE();
    IF (CAST(@Ahora AS DATE) > @FechaFin
        OR (CAST(@Ahora AS DATE) = @FechaFin AND CAST(@Ahora AS TIME) > CAST(dbo.fn_Parametro('HoraCheckOut') AS TIME)))
       AND NOT EXISTS (SELECT 1 FROM CargosAdicionales WHERE ReservacionId = @ReservacionId AND EsLateCheckout = 1)
    BEGIN
        DECLARE @MontoLate DECIMAL(10,2) = ROUND(@Subtotal / (SELECT DATEDIFF(DAY, FechaInicio, FechaFin) FROM Reservaciones WHERE Id = @ReservacionId)
                                                 * CAST(dbo.fn_Parametro('PorcentajeLateCheckout') AS DECIMAL(10,2)) / 100, 2);
        INSERT INTO CargosAdicionales (ReservacionId, Concepto, Monto, Impuesto, EsLateCheckout, UsuarioId)
        VALUES (@ReservacionId, 'Salida tardía (late check-out)', @MontoLate,
                ROUND(@MontoLate * CAST(dbo.fn_Parametro('IVA') AS DECIMAL(10,2)) / 100, 2), 1, @UsuarioId);

        EXEC sp_ActualizarPago @ReservacionId = @ReservacionId;
    END

    -- si queda saldo no se libera la cuenta (el cargo de late check-out sí queda guardado)
    DECLARE @Saldo DECIMAL(10,2) = dbo.fn_SaldoReservacion(@ReservacionId);
    IF @Saldo > 0
    BEGIN
        DECLARE @Msg NVARCHAR(200) = 'El huésped tiene un saldo pendiente de ' + CAST(@Saldo AS VARCHAR(20)) + '. Debe pagarlo antes del check-out.';
        THROW 50003, @Msg, 1;
    END
    -- saldo a favor (ej: se canceló un pedido ya pagado): hay que reversar el abono sobrante primero
    IF @Saldo < 0
    BEGIN
        DECLARE @MsgFavor NVARCHAR(200) = 'El huésped tiene un saldo a favor de ' + CAST(-@Saldo AS VARCHAR(20)) + '. Reverse el abono sobrante antes del check-out.';
        THROW 50003, @MsgFavor, 1;
    END

    BEGIN TRANSACTION;
    BEGIN TRY
        EXEC sp_set_session_context N'UsuarioId', @UsuarioId;
        EXEC sp_set_session_context N'Motivo', N'Check-out';

        UPDATE Estadias SET CheckOutReal = GETDATE(), UsuarioCheckOutId = @UsuarioId WHERE ReservacionId = @ReservacionId;

        UPDATE Reservaciones SET EstadoReservacionId = 4 WHERE Id = @ReservacionId;   -- 4 = Completada

        UPDATE Habitaciones SET EstadoHabitacionId = 4                               -- 4 = EnLimpieza
        WHERE Id IN (SELECT HabitacionId FROM ReservacionHabitaciones WHERE ReservacionId = @ReservacionId);

        EXEC sp_set_session_context N'Motivo', NULL;

        INSERT INTO HistorialReservacion (ReservacionId, EstadoAnteriorId, EstadoNuevoId, UsuarioId, Motivo)
        VALUES (@ReservacionId, 3, 4, @UsuarioId, 'Check-out');

        --  Factura: encabezado
        DECLARE @FacturaId INT;
        DECLARE @Numero NVARCHAR(25) = 'FAC-' + CAST(YEAR(GETDATE()) AS VARCHAR) + '-'
                                     + RIGHT('000000' + CAST(NEXT VALUE FOR SeqFactura AS VARCHAR), 6);

        INSERT INTO Facturas (NumeroFactura, ClienteId, ReservacionId, Subtotal, Descuento, Impuestos, Total, TotalPagado, UsuarioId)
        SELECT @Numero, r.ClienteId, r.Id,
               r.Subtotal + ISNULL(ca.Monto, 0) + ISNULL(pe.Subtotal, 0) + ISNULL(pe.Recargo, 0) + ISNULL(aj.Cargos, 0),
               r.Descuento + ISNULL(pe.Descuento, 0) + ISNULL(aj.Rebajas, 0),
               r.Impuestos + ISNULL(ca.Impuesto, 0) + ISNULL(pe.Impuestos, 0),
               r.Total + ISNULL(ca.Monto + ca.Impuesto, 0) + ISNULL(pe.Total, 0) + ISNULL(aj.Cargos, 0) - ISNULL(aj.Rebajas, 0),
               (SELECT TotalAbonado FROM Pagos WHERE ReservacionId = r.Id),
               @UsuarioId
        FROM Reservaciones r
        OUTER APPLY (SELECT SUM(Monto) AS Monto, SUM(Impuesto) AS Impuesto
                     FROM CargosAdicionales WHERE ReservacionId = r.Id) ca
        OUTER APPLY (SELECT SUM(Subtotal) AS Subtotal, SUM(Recargo) AS Recargo, SUM(Descuento) AS Descuento,
                            SUM(Impuestos) AS Impuestos, SUM(Total) AS Total
                     FROM PedidosRestaurante
                     WHERE ReservacionId = r.Id AND CargoAHabitacion = 1 AND EstadoPedidoId <> 7) pe   -- 7 = Cancelado
        OUTER APPLY (SELECT SUM(CASE WHEN Monto > 0 THEN Monto ELSE 0 END) AS Cargos,
                            SUM(CASE WHEN Monto < 0 THEN -Monto ELSE 0 END) AS Rebajas
                     FROM AjustesCuenta WHERE ReservacionId = r.Id) aj
        WHERE r.Id = @ReservacionId;

        SET @FacturaId = SCOPE_IDENTITY();

        --  Factura: detalle
        -- hospedaje
        INSERT INTO FacturaDetalles (FacturaId, TipoConcepto, Descripcion, Cantidad, PrecioUnitario, Subtotal)
        SELECT @FacturaId, 'Hospedaje', 'Habitación ' + h.Numero + ' - ' + t.Nombre,
               DATEDIFF(DAY, rh.FechaInicio, rh.FechaFin),
               ROUND(rh.Subtotal / DATEDIFF(DAY, rh.FechaInicio, rh.FechaFin), 2), rh.Subtotal
        FROM ReservacionHabitaciones rh
        INNER JOIN Habitaciones h ON h.Id = rh.HabitacionId
        INNER JOIN TiposHabitacion t ON t.Id = h.TipoHabitacionId
        WHERE rh.ReservacionId = @ReservacionId;

        -- descuento del hospedaje (ya va restado en el total; aquí se muestra cuál fue)
        INSERT INTO FacturaDetalles (FacturaId, TipoConcepto, Descripcion, Cantidad, PrecioUnitario, Subtotal)
        SELECT @FacturaId, 'Descuento', LEFT('Descuento ' + ISNULL(ds.Codigo, ds.Nombre) + ' (hospedaje)', 200), 1, -r.Descuento, -r.Descuento
        FROM Reservaciones r
        LEFT JOIN Descuentos ds ON ds.Id = r.DescuentoId
        WHERE r.Id = @ReservacionId AND r.Descuento > 0;

        -- cargos adicionales
        INSERT INTO FacturaDetalles (FacturaId, TipoConcepto, Descripcion, Cantidad, PrecioUnitario, Subtotal)
        SELECT @FacturaId, 'CargoAdicional', Concepto, 1, Monto, Monto
        FROM CargosAdicionales WHERE ReservacionId = @ReservacionId;

        -- cada platillo consumido y cargado a la habitación, con su pedido y la fecha
        INSERT INTO FacturaDetalles (FacturaId, TipoConcepto, Descripcion, Cantidad, PrecioUnitario, Subtotal)
        SELECT @FacturaId, 'Restaurante',
               LEFT(pl.Nombre + ' (pedido #' + CAST(p.Id AS VARCHAR) + ', ' + p.Modalidad + ', '
                    + FORMAT(p.FechaPedido, 'dd/MM/yyyy HH:mm') + ')', 200),
               d.Cantidad, d.PrecioUnitario, d.Subtotal
        FROM PedidosRestaurante p
        INNER JOIN DetallePedidos d ON d.PedidoId = p.Id
        INNER JOIN Platillos pl ON pl.Id = d.PlatilloId
        WHERE p.ReservacionId = @ReservacionId AND p.CargoAHabitacion = 1 AND p.EstadoPedidoId <> 7
        ORDER BY p.FechaPedido, p.Id, d.Id;

        INSERT INTO FacturaDetalles (FacturaId, TipoConcepto, Descripcion, Cantidad, PrecioUnitario, Subtotal)
        SELECT @FacturaId, 'Hospedaje', N'Plan todo incluido de la estadía', 1, MontoTodoIncluido, MontoTodoIncluido
        FROM dbo.Reservaciones WHERE Id = @ReservacionId AND TodoIncluido = 1;

        -- descuento de cada pedido, para que se vea cuál se aplicó
        INSERT INTO FacturaDetalles (FacturaId, TipoConcepto, Descripcion, Cantidad, PrecioUnitario, Subtotal)
        SELECT @FacturaId, 'Descuento',
               LEFT('Descuento ' + ISNULL(ds.Codigo, ds.Nombre) + ' (pedido #' + CAST(p.Id AS VARCHAR) + ')', 200),
               1, -p.Descuento, -p.Descuento
        FROM PedidosRestaurante p
        LEFT JOIN Descuentos ds ON ds.Id = p.DescuentoId
        WHERE p.ReservacionId = @ReservacionId AND p.CargoAHabitacion = 1 AND p.EstadoPedidoId <> 7 AND p.Descuento > 0
        ORDER BY p.FechaPedido, p.Id;

        -- recargo de room service
        INSERT INTO FacturaDetalles (FacturaId, TipoConcepto, Descripcion, Cantidad, PrecioUnitario, Subtotal)
        SELECT @FacturaId, 'Recargo', 'Recargo por room service', 1, SUM(Recargo), SUM(Recargo)
        FROM PedidosRestaurante
        WHERE ReservacionId = @ReservacionId AND CargoAHabitacion = 1 AND EstadoPedidoId <> 7
        HAVING SUM(Recargo) > 0;

        -- ajustes autorizados (las rebajas salen en negativo)
        INSERT INTO FacturaDetalles (FacturaId, TipoConcepto, Descripcion, Cantidad, PrecioUnitario, Subtotal)
        SELECT @FacturaId, 'Ajuste', Motivo, 1, Monto, Monto
        FROM AjustesCuenta WHERE ReservacionId = @ReservacionId;

        -- la cuenta (y con ella todos sus abonos) queda ligada a esta factura
        UPDATE Pagos SET FacturaId = @FacturaId WHERE ReservacionId = @ReservacionId;

        INSERT INTO Auditoria (UsuarioId, Accion, Entidad, EntidadId, Datos)
        VALUES (@UsuarioId, 'CheckOut', 'Reservacion', @ReservacionId, @Numero);

        COMMIT;
        SELECT @FacturaId AS FacturaId, @Numero AS NumeroFactura;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK;
        THROW;
    END CATCH
END
GO

CREATE OR ALTER PROCEDURE dbo.sp_RecalcularPedido
    @PedidoId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @Subtotal DECIMAL(10,2), @DescuentoId INT, @Modalidad NVARCHAR(20);
    SELECT @Subtotal = ISNULL(SUM(Subtotal), 0) FROM DetallePedidos WHERE PedidoId = @PedidoId;
    SELECT @DescuentoId = DescuentoId, @Modalidad = Modalidad FROM PedidosRestaurante WHERE Id = @PedidoId;

    DECLARE @Descuento DECIMAL(10,2) = dbo.fn_MontoDescuento(@DescuentoId, @Subtotal, 'Restaurante');
    DECLARE @Recargo DECIMAL(10,2) = 0;

    IF @Modalidad = 'RoomService'
        SET @Recargo = ROUND((@Subtotal - @Descuento) * CAST(dbo.fn_Parametro('RecargoRoomService') AS DECIMAL(10,2)) / 100, 2);

    DECLARE @Impuestos DECIMAL(10,2) = ROUND((@Subtotal - @Descuento + @Recargo) * CAST(dbo.fn_Parametro('IVA') AS DECIMAL(10,2)) / 100, 2);

    IF EXISTS (SELECT 1 FROM dbo.PedidosRestaurante WHERE Id = @PedidoId AND TodoIncluido = 1)
    BEGIN
        SET @Descuento = @Subtotal;
        SET @Recargo = 0;
        SET @Impuestos = 0;
    END;

    UPDATE PedidosRestaurante
    SET Subtotal = @Subtotal, Descuento = @Descuento, Recargo = @Recargo, Impuestos = @Impuestos,
        Total = @Subtotal - @Descuento + @Recargo + @Impuestos
    WHERE Id = @PedidoId;

    -- actualiza la cuenta donde se cobra el pedido: la de la reservación o la del propio pedido
    DECLARE @ReservacionId INT = (SELECT ReservacionId FROM PedidosRestaurante WHERE Id = @PedidoId AND CargoAHabitacion = 1);
    IF @ReservacionId IS NOT NULL
        EXEC sp_ActualizarPago @ReservacionId = @ReservacionId;
    ELSE
        EXEC sp_ActualizarPago @PedidoId = @PedidoId;
END
GO

CREATE OR ALTER PROCEDURE dbo.sp_FacturarPedidoTodoIncluido
    @PedidoId INT,
    @UsuarioId INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    DECLARE @PagoId INT, @FacturaId INT, @Subtotal DECIMAL(10,2), @Numero NVARCHAR(25);
    BEGIN TRY
        BEGIN TRANSACTION;
        SELECT @PagoId = Id, @FacturaId = FacturaId FROM dbo.Pagos WITH (UPDLOCK, HOLDLOCK)
        WHERE PedidoId = @PedidoId;
        SELECT @Subtotal = Subtotal FROM dbo.PedidosRestaurante WITH (UPDLOCK, HOLDLOCK)
        WHERE Id = @PedidoId AND TodoIncluido = 1 AND CargoAHabitacion = 0 AND EstadoPedidoId <> 7;
        IF @PagoId IS NULL OR @Subtotal IS NULL
            THROW 50001, 'El pedido no corresponde a un consumo incluido vigente.', 1;
        IF @FacturaId IS NOT NULL
        BEGIN
            COMMIT;
            SELECT Id AS FacturaId, NumeroFactura FROM dbo.Facturas WHERE Id = @FacturaId;
            RETURN;
        END;
        IF NOT EXISTS (SELECT 1 FROM dbo.DetallePedidos WHERE PedidoId = @PedidoId)
            THROW 50001, 'Agregue los productos antes de emitir el comprobante.', 1;
        EXEC dbo.sp_RecalcularPedido @PedidoId = @PedidoId;
        SELECT @Subtotal = Subtotal FROM dbo.PedidosRestaurante WHERE Id = @PedidoId;
        SET @Numero = 'FAC-' + CAST(YEAR(GETDATE()) AS VARCHAR) + '-'
            + RIGHT('000000' + CAST(NEXT VALUE FOR dbo.SeqFactura AS VARCHAR), 6);
        INSERT dbo.Facturas (NumeroFactura, ClienteId, PedidoId, Subtotal, Descuento, Impuestos, Total, TotalPagado, UsuarioId)
        SELECT @Numero, ClienteId, Id, @Subtotal, @Subtotal, 0, 0, 0, @UsuarioId
        FROM dbo.PedidosRestaurante WHERE Id = @PedidoId;
        SET @FacturaId = SCOPE_IDENTITY();
        INSERT dbo.FacturaDetalles (FacturaId, TipoConcepto, Descripcion, Cantidad, PrecioUnitario, Subtotal)
        SELECT @FacturaId, 'Restaurante', pl.Nombre, d.Cantidad, d.PrecioUnitario, d.Subtotal
        FROM dbo.DetallePedidos d JOIN dbo.Platillos pl ON pl.Id = d.PlatilloId WHERE d.PedidoId = @PedidoId;
        INSERT dbo.FacturaDetalles (FacturaId, TipoConcepto, Descripcion, Cantidad, PrecioUnitario, Subtotal)
        VALUES (@FacturaId, 'Descuento', N'Cobertura del plan todo incluido (100 %)', 1, -@Subtotal, -@Subtotal);
        -- No hay un cobro ni un abono ficticio: el consumo está cubierto por el plan de hospedaje.
        UPDATE dbo.Pagos SET FacturaId = @FacturaId, EstadoPagoId = 3, MontoTotal = 0, TotalAbonado = 0,
            FechaActualizacion = GETDATE() WHERE Id = @PagoId;
        INSERT dbo.Auditoria (UsuarioId, Accion, Entidad, EntidadId, Datos)
        VALUES (@UsuarioId, N'FacturarTodoIncluido', N'Pedido', @PedidoId, @Numero);
        COMMIT;
        SELECT @FacturaId AS FacturaId, @Numero AS NumeroFactura;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK;
        THROW;
    END CATCH;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_PagarPedido
    @PedidoId INT,
    @MetodoPagoId INT,
    @Referencia NVARCHAR(100) = NULL,
    @UltimosDigitos CHAR(4) = NULL,
    @UsuarioId INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    IF EXISTS (SELECT 1 FROM dbo.PedidosRestaurante WHERE Id = @PedidoId AND TodoIncluido = 1)
    BEGIN
        EXEC dbo.sp_FacturarPedidoTodoIncluido @PedidoId = @PedidoId, @UsuarioId = @UsuarioId;
        RETURN;
    END;
    BEGIN TRY
        BEGIN TRANSACTION;

        DECLARE @PagoId INT, @Total DECIMAL(10, 2), @Pendiente DECIMAL(10, 2),
            @ClienteId INT, @CargoHab BIT, @Estado INT, @FacturaId INT;

        -- Aplicación y recepción toman los mismos bloqueos, en el mismo orden.
        SELECT @PagoId = Id FROM dbo.Pagos WITH (UPDLOCK, HOLDLOCK) WHERE PedidoId = @PedidoId;
        SELECT @Total = Total, @ClienteId = ClienteId, @CargoHab = CargoAHabitacion, @Estado = EstadoPedidoId
        FROM dbo.PedidosRestaurante WITH (UPDLOCK, HOLDLOCK) WHERE Id = @PedidoId;
        IF @Total IS NULL
            THROW 50004, 'El pedido no existe.', 1;
        IF @CargoHab = 1
            THROW 50001, 'Este pedido pertenece a la cuenta de la habitación.', 1;
        IF @PagoId IS NULL OR @Estado = 7 OR @Total <= 0
            THROW 50001, 'El pedido ya no admite pagos.', 1;
        IF EXISTS (SELECT 1 FROM dbo.Facturas WHERE PedidoId = @PedidoId)
            THROW 50002, 'El pedido ya fue pagado.', 1;
        IF NOT EXISTS (SELECT 1 FROM dbo.MetodosPago WHERE Id = @MetodoPagoId AND Activo = 1)
            THROW 50001, 'Método de pago no válido.', 1;
        IF @Referencia IS NULL AND (SELECT RequiereReferencia FROM dbo.MetodosPago WHERE Id = @MetodoPagoId) = 1
            THROW 50001, 'Este método requiere referencia.', 1;
        IF @Referencia IS NOT NULL AND EXISTS (SELECT 1 FROM dbo.Abonos WHERE Referencia = @Referencia)
            THROW 50002, 'Ya existe un abono con esa referencia.', 1;

        EXEC dbo.sp_ActualizarPago @PedidoId = @PedidoId;
        SELECT @Pendiente = Saldo FROM dbo.Pagos WHERE Id = @PagoId AND EstadoPagoId <> 4;
        IF @Pendiente IS NULL OR @Pendiente <= 0
            THROW 50001, 'La cuenta no tiene saldo pendiente.', 1;

        DECLARE @Numero NVARCHAR(25) = 'FAC-'+CAST(YEAR(GETDATE()) AS VARCHAR)+'-'
            +RIGHT('000000'+CAST(NEXT VALUE FOR dbo.SeqFactura AS VARCHAR), 6);
        INSERT INTO dbo.Facturas (NumeroFactura, ClienteId, PedidoId, Subtotal, Descuento, Impuestos, Total, TotalPagado, UsuarioId)
        SELECT @Numero, ClienteId, Id, Subtotal+Recargo, Descuento, Impuestos, Total, Total, @UsuarioId
        FROM dbo.PedidosRestaurante WHERE Id = @PedidoId;
        SET @FacturaId = SCOPE_IDENTITY();

        INSERT INTO dbo.FacturaDetalles (FacturaId, TipoConcepto, Descripcion, Cantidad, PrecioUnitario, Subtotal)
        SELECT @FacturaId,'Restaurante', pl.Nombre, d.Cantidad, d.PrecioUnitario, d.Subtotal
        FROM dbo.DetallePedidos d JOIN dbo.Platillos pl ON pl.Id = d.PlatilloId WHERE d.PedidoId = @PedidoId;
        INSERT INTO dbo.FacturaDetalles (FacturaId, TipoConcepto, Descripcion, Cantidad, PrecioUnitario, Subtotal)
        SELECT @FacturaId,'Recargo','Recargo por room service', 1, Recargo, Recargo
        FROM dbo.PedidosRestaurante WHERE Id = @PedidoId AND Recargo > 0;

        -- Si ya hubo abonos, cobra únicamente lo que resta.
        INSERT INTO dbo.Abonos (PagoId, MetodoPagoId, Monto, Referencia, UltimosDigitosTarjeta, UsuarioId)
        VALUES (@PagoId, @MetodoPagoId, @Pendiente, @Referencia, @UltimosDigitos, @UsuarioId);
        UPDATE dbo.Pagos SET FacturaId = @FacturaId WHERE Id = @PagoId;
        EXEC dbo.sp_ActualizarPago @PedidoId = @PedidoId;
        INSERT INTO dbo.Auditoria (UsuarioId, Accion, Entidad, EntidadId, Datos)
        VALUES (@UsuarioId,'PagarPedido','Pedido', @PedidoId, @Numero);
        COMMIT;

        SELECT @FacturaId AS FacturaId, @Numero AS NumeroFactura;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0
            ROLLBACK;
        THROW;
    END CATCH
END
GO

CREATE OR ALTER PROCEDURE dbo.sp_CambiarEstadoPedido
    @PedidoId INT,
    @NuevoEstadoId INT,
    @UsuarioId INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        DECLARE @ReservaCargo INT, @Cuenta INT;
        SELECT @ReservaCargo = CASE WHEN CargoAHabitacion = 1 THEN ReservacionId END
        FROM dbo.PedidosRestaurante WHERE Id = @PedidoId;
        SELECT @Cuenta = Id FROM dbo.Pagos WITH (UPDLOCK, HOLDLOCK)
        WHERE PedidoId = @PedidoId OR (@ReservaCargo IS NOT NULL AND ReservacionId = @ReservaCargo);
        DECLARE @OrdenActual INT, @EsFinal BIT, @PermiteCancelar BIT;
        SELECT @OrdenActual = e.Orden, @EsFinal = e.EsFinal, @PermiteCancelar = e.PermiteCancelar
        FROM PedidosRestaurante p WITH (UPDLOCK, HOLDLOCK) INNER JOIN EstadosPedido e ON e.Id = p.EstadoPedidoId
        WHERE p.Id = @PedidoId;

        DECLARE @NuevoNombre NVARCHAR(30), @NuevoOrden INT;
        SELECT @NuevoNombre = Nombre, @NuevoOrden = Orden FROM EstadosPedido WHERE Id = @NuevoEstadoId;

        IF @OrdenActual IS NULL
            THROW 50004, 'El pedido no existe.', 1;
        IF @NuevoNombre IS NULL
            THROW 50001, 'El estado no existe.', 1;
        IF @EsFinal = 1
            THROW 50001, 'El pedido ya fue entregado o cancelado.', 1;
        IF @NuevoNombre = 'Cancelado' AND @PermiteCancelar = 0
            THROW 50001, 'El pedido ya está en preparación y no se puede cancelar.', 1;
        IF @NuevoNombre = 'Cancelado' AND dbo.fn_PedidoFacturado(@PedidoId) = 1
            AND NOT EXISTS (SELECT 1 FROM dbo.PedidosRestaurante WHERE Id = @PedidoId AND TodoIncluido = 1)
            THROW 50001, 'El pedido ya fue pagado o facturado y no se puede cancelar.', 1;
        IF @NuevoNombre <> 'Cancelado' AND @NuevoOrden <= @OrdenActual
            THROW 50001, 'El pedido no puede regresar a un estado anterior.', 1;
        IF @NuevoNombre <> 'Cancelado' AND NOT EXISTS (SELECT 1 FROM DetallePedidos WHERE PedidoId = @PedidoId)
            THROW 50001, 'El pedido no tiene platillos.', 1;

        UPDATE PedidosRestaurante SET EstadoPedidoId = @NuevoEstadoId WHERE Id = @PedidoId;

        INSERT INTO HistorialEstadoPedido (PedidoId, EstadoPedidoId, UsuarioId) VALUES (@PedidoId, @NuevoEstadoId, @UsuarioId);

        -- un pedido cancelado ya no se cobra: se recalcula la cuenta
        IF @NuevoNombre = 'Cancelado'
            EXEC sp_RecalcularPedido @PedidoId;
        IF @NuevoNombre <> 'Cancelado'
            AND EXISTS (SELECT 1 FROM dbo.PedidosRestaurante WHERE Id = @PedidoId AND TodoIncluido = 1)
            EXEC dbo.sp_FacturarPedidoTodoIncluido @PedidoId = @PedidoId, @UsuarioId = @UsuarioId;
        COMMIT;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0
            ROLLBACK;
        THROW;
    END CATCH
END
GO
CREATE OR ALTER PROCEDURE dbo.sp_CrearPedido
    @ClienteId INT,
    @Modalidad NVARCHAR(20),
    @CargarAHabitacion BIT = 0,
    @FechaHoraDeseada DATETIME = NULL,
    @Instrucciones NVARCHAR(300) = NULL,
    @UsuarioId INT = NULL,
    @CodigoDescuento NVARCHAR(20) = NULL,
    @EsperarTodoIncluido BIT = 0
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    IF NOT EXISTS (SELECT 1 FROM dbo.Clientes c JOIN dbo.EstadosUsuario e ON e.Id = c.EstadoUsuarioId
        WHERE c.Id = @ClienteId AND e.PermiteAcceso = 1)
        THROW 50001, 'El cliente no existe o no está activo.', 1;
    IF @Modalidad NOT IN ('RoomService', 'Mesa', 'Piscina')
        THROW 50001, 'La modalidad no es válida.', 1;

    DECLARE @DescuentoId INT;
    IF @CodigoDescuento IS NOT NULL
    BEGIN
        SET @DescuentoId = dbo.fn_DescuentoValido(@CodigoDescuento, 'Restaurante');
        IF @DescuentoId IS NULL
            THROW 50001, 'El descuento no es válido para restaurante.', 1;
    END;
    ELSE
        SELECT @DescuentoId = DescuentoId FROM dbo.Clientes WHERE Id = @ClienteId;

    DECLARE @ReservacionId INT, @HabitacionId INT, @Cuenta INT, @TodoIncluido BIT = 0;
    DECLARE @Ahora DATETIME = CONVERT(DATETIME, DATEADD(HOUR, -6, SYSUTCDATETIME()));
    DECLARE @LimitePlan DATETIME, @PedidoId INT;
    SELECT TOP (1) @ReservacionId = r.Id
    FROM dbo.Reservaciones r JOIN dbo.Estadias e ON e.ReservacionId = r.Id
    WHERE r.ClienteId = @ClienteId AND r.EstadoReservacionId = 3 AND e.CheckOutReal IS NULL
    ORDER BY e.CheckInReal DESC, r.Id DESC;

    BEGIN TRY
        BEGIN TRANSACTION;
        IF @ReservacionId IS NOT NULL
        BEGIN
            -- Coincide con el orden de bloqueo de los pagos y la llegada.
            SELECT @Cuenta = Id FROM dbo.Pagos WITH (UPDLOCK, HOLDLOCK)
            WHERE ReservacionId = @ReservacionId;
            SELECT @TodoIncluido = r.TodoIncluido,
                @LimitePlan = CAST(r.FechaFin AS DATETIME)
                    + CAST(CAST(dbo.fn_Parametro('HoraCheckOut') AS TIME) AS DATETIME)
            FROM dbo.Reservaciones r WITH (UPDLOCK, HOLDLOCK)
            JOIN dbo.Estadias e WITH (HOLDLOCK) ON e.ReservacionId = r.Id
            WHERE r.Id = @ReservacionId AND r.ClienteId = @ClienteId AND r.EstadoReservacionId = 3
                AND e.CheckOutReal IS NULL AND e.CheckInReal <= @Ahora;
            IF @@ROWCOUNT = 0
                THROW 50002, 'La estadía cambió. Actualice los datos antes de pedir.', 1;
            SELECT TOP (1) @HabitacionId = HabitacionId FROM dbo.ReservacionHabitaciones
            WHERE ReservacionId = @ReservacionId ORDER BY Id;
            IF @TodoIncluido = 1 AND (@Ahora >= @LimitePlan OR ISNULL(@FechaHoraDeseada, @Ahora) >= @LimitePlan)
                THROW 50001, 'El pedido queda fuera de la vigencia del todo incluido. Consulte con recepción.', 1;
            -- El consumo incluido tiene factura propia en cero, sin sumar deuda al hospedaje.
            SET @CargarAHabitacion = CASE WHEN @TodoIncluido = 1 THEN 0 ELSE 1 END;
            IF @TodoIncluido = 1 SET @DescuentoId = NULL;
        END;
        ELSE IF @CargarAHabitacion = 1 OR @Modalidad = 'RoomService'
            THROW 50001, 'Esta opción requiere una estadía activa con check-in registrado.', 1;

        IF @EsperarTodoIncluido = 1 AND @TodoIncluido = 0
            THROW 50001, 'El todo incluido ya no está activo. Revise su estadía antes de pedir.', 1;

        INSERT dbo.PedidosRestaurante (ClienteId, ReservacionId, HabitacionId, Modalidad, CargoAHabitacion,
            DescuentoId, FechaHoraDeseada, Instrucciones, UsuarioId, TodoIncluido)
        VALUES (@ClienteId, @ReservacionId, @HabitacionId, @Modalidad, @CargarAHabitacion,
            @DescuentoId, @FechaHoraDeseada, @Instrucciones, @UsuarioId, @TodoIncluido);
        SET @PedidoId = SCOPE_IDENTITY();
        INSERT dbo.HistorialEstadoPedido (PedidoId, EstadoPedidoId, UsuarioId) VALUES (@PedidoId, 1, @UsuarioId);
        IF @CargarAHabitacion = 0
            INSERT dbo.Pagos (ClienteId, PedidoId) VALUES (@ClienteId, @PedidoId);
        COMMIT;
        SELECT @PedidoId AS PedidoId;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK;
        THROW;
    END CATCH;
END;
GO
