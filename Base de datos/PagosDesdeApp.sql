SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

USE HotelBD;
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
        COMMIT;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0
            ROLLBACK;
        THROW;
    END CATCH
END
GO
