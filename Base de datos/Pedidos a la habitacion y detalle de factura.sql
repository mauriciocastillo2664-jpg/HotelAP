-- pedidos de huéspedes van siempre a la habitación y la factura de salida detalla fechas y descuentos
USE HotelBD;
GO
-- sqlcmd las trae apagadas y los procedimientos guardan el valor con que se crearon
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO
SET NOCOUNT ON;

-- el detalle de factura acepta líneas de descuento
DECLARE @Restriccion SYSNAME = (
    SELECT cc.name FROM sys.check_constraints cc
    INNER JOIN sys.columns c ON c.object_id = cc.parent_object_id AND c.column_id = cc.parent_column_id
    WHERE cc.parent_object_id = OBJECT_ID('dbo.FacturaDetalles') AND c.name = 'TipoConcepto');
IF @Restriccion IS NOT NULL
    EXEC ('ALTER TABLE dbo.FacturaDetalles DROP CONSTRAINT ' + @Restriccion);
ALTER TABLE dbo.FacturaDetalles ADD CONSTRAINT CK_FacturaDetalles_Tipo
    CHECK (TipoConcepto IN ('Hospedaje', 'CargoAdicional', 'Restaurante', 'Recargo', 'Ajuste', 'Descuento'));
GO

CREATE OR ALTER PROCEDURE sp_CrearPedido
    @ClienteId INT,
    @Modalidad NVARCHAR(20),
    @CargarAHabitacion BIT = 0,
    @FechaHoraDeseada DATETIME = NULL,
    @Instrucciones NVARCHAR(300) = NULL,
    @UsuarioId INT = NULL,
    @CodigoDescuento NVARCHAR(20) = NULL         -- código promocional opcional (ej: HAPPY20)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM Clientes c INNER JOIN EstadosUsuario e ON e.Id = c.EstadoUsuarioId
                   WHERE c.Id = @ClienteId AND e.PermiteAcceso = 1)
        THROW 50001, 'El cliente no existe o no está activo.', 1;
    IF @Modalidad NOT IN ('RoomService', 'Mesa', 'Piscina')
        THROW 50001, 'Modalidad no válida (RoomService, Mesa o Piscina).', 1;

    -- el código promocional tiene prioridad sobre el descuento fijo del cliente
    DECLARE @DescuentoId INT;
    IF @CodigoDescuento IS NOT NULL
    BEGIN
        SET @DescuentoId = dbo.fn_DescuentoValido(@CodigoDescuento, 'Restaurante');
        IF @DescuentoId IS NULL
            THROW 50001, 'El código de descuento no existe, está vencido o no aplica al restaurante.', 1;
    END
    ELSE
        SELECT @DescuentoId = DescuentoId FROM Clientes WHERE Id = @ClienteId;

    DECLARE @ReservacionId INT = NULL, @HabitacionId INT = NULL;

    SELECT TOP 1 @ReservacionId = r.Id, @HabitacionId = rh.HabitacionId
    FROM Reservaciones r
    INNER JOIN ReservacionHabitaciones rh ON rh.ReservacionId = r.Id
    WHERE r.ClienteId = @ClienteId AND r.EstadoReservacionId = 3;   -- 3 = EnCurso

    -- hospedado: todo va a la cuenta de la habitación y se paga en el check-out
    IF @ReservacionId IS NOT NULL
        SET @CargarAHabitacion = 1;
    ELSE IF @CargarAHabitacion = 1 OR @Modalidad = 'RoomService'
        THROW 50001, 'El cliente no tiene una estadía activa: no se puede cargar a la habitación ni pedir room service.', 1;

    BEGIN TRANSACTION;
        INSERT INTO PedidosRestaurante (ClienteId, ReservacionId, HabitacionId, Modalidad, CargoAHabitacion,
                                        DescuentoId, FechaHoraDeseada, Instrucciones, UsuarioId)
        VALUES (@ClienteId, @ReservacionId, @HabitacionId, @Modalidad, @CargarAHabitacion,
                @DescuentoId, @FechaHoraDeseada, @Instrucciones, @UsuarioId);

        DECLARE @PedidoId INT = SCOPE_IDENTITY();

        INSERT INTO HistorialEstadoPedido (PedidoId, EstadoPedidoId, UsuarioId) VALUES (@PedidoId, 1, @UsuarioId);

        -- si no se carga a la habitación, el pedido tiene su propia cuenta
        IF @CargarAHabitacion = 0
            INSERT INTO Pagos (ClienteId, PedidoId) VALUES (@ClienteId, @PedidoId);
    COMMIT;

    SELECT @PedidoId AS PedidoId;
END
GO

CREATE OR ALTER PROCEDURE sp_CheckOut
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
