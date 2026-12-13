namespace Hotel.AccesoDatos.Implementaciones;

internal static class ConsultasReportePeriodo
{
    internal const string Ocupacion = """
        SELECT CONVERT(date,d.dia) fecha,t.Nombre tipo,eh.Nombre estadoActual,
            inventario.total habitacionesActivas,
            reales.total nochesOcupadas,
            reservas.total habitacionesReservadas,
            CONVERT(decimal(6,2),CASE WHEN inventario.total=0 THEN 0
                ELSE 100.0*reales.total/inventario.total END) porcentajeOcupacion
        FROM (
            SELECT DATEADD(day,n.numero,@desde) dia
            FROM (SELECT TOP(366) ROW_NUMBER() OVER(ORDER BY object_id)-1 numero FROM sys.all_objects) n
            WHERE n.numero<DATEDIFF(day,@desde,@fin)
        ) d
        CROSS JOIN dbo.TiposHabitacion t
        CROSS JOIN dbo.EstadosHabitacion eh
        CROSS APPLY (
            SELECT COUNT(*) total FROM dbo.Habitaciones h
            WHERE h.TipoHabitacionId=t.Id AND h.EstadoHabitacionId=eh.Id AND h.Activo=1
        ) inventario
        CROSS APPLY (
            SELECT COUNT(DISTINCT h.Id) total
            FROM dbo.Habitaciones h
            JOIN dbo.ReservacionHabitaciones rh ON rh.HabitacionId=h.Id
            JOIN dbo.Estadias e ON e.ReservacionId=rh.ReservacionId
            WHERE h.TipoHabitacionId=t.Id AND h.EstadoHabitacionId=eh.Id AND h.Activo=1 AND d.dia<=@hoy
              AND e.CheckInReal<DATEADD(day,1,d.dia)
              AND (e.CheckOutReal IS NULL OR e.CheckOutReal>=DATEADD(day,1,d.dia))
        ) reales
        CROSS APPLY (
            SELECT COUNT(DISTINCT h.Id) total
            FROM dbo.Habitaciones h
            JOIN dbo.ReservacionHabitaciones rh ON rh.HabitacionId=h.Id
            JOIN dbo.Reservaciones r ON r.Id=rh.ReservacionId
            WHERE h.TipoHabitacionId=t.Id AND h.EstadoHabitacionId=eh.Id AND h.Activo=1
              AND rh.FechaInicio<=d.dia AND rh.FechaFin>d.dia
              AND r.EstadoReservacionId IN(1,2,3)
        ) reservas
        WHERE t.Activo=1 AND inventario.total>0 AND (@tipo IS NULL OR t.Id=@tipo)
          AND (@estadoHabitacion IS NULL OR eh.Id=@estadoHabitacion)
        """;
    internal const string Reservaciones = """
        SELECT r.Id id,r.Codigo codigo,c.Nombres+N' '+c.Apellidos cliente,
            r.FechaInicio entrada,r.FechaFin salida,er.Nombre estado,
            r.Total totalReserva,r.AnticipoRequerido anticipoRequerido
        FROM dbo.Reservaciones r
        JOIN dbo.Clientes c ON c.Id=r.ClienteId
        JOIN dbo.EstadosReservacion er ON er.Id=r.EstadoReservacionId
        WHERE r.FechaInicio<@fin AND r.FechaFin>@desde
          AND (@cliente IS NULL OR r.ClienteId=@cliente)
          AND (@estado IS NULL OR r.EstadoReservacionId=@estado)
          AND (@tipo IS NULL OR EXISTS(SELECT 1 FROM dbo.ReservacionHabitaciones rh
              JOIN dbo.Habitaciones h ON h.Id=rh.HabitacionId
              WHERE rh.ReservacionId=r.Id AND h.TipoHabitacionId=@tipo))
        """;
    internal const string Ventas = """
        SELECT pl.Id id,pl.Nombre platillo,c.Nombre categoria,
            SUM(CONVERT(bigint,d.Cantidad)) cantidad,
            COUNT(DISTINCT p.Id) pedidos,
            SUM(COALESCE(d.Subtotal,d.PrecioUnitario*d.Cantidad)) subtotalPlatillos,
            SUM(CASE WHEN p.TodoIncluido=1 THEN CONVERT(bigint,d.Cantidad) ELSE 0 END) cantidadIncluida,
            SUM(CASE WHEN p.TodoIncluido=0 THEN CONVERT(bigint,d.Cantidad) ELSE 0 END) cantidadFueraPlan,
            SUM(CASE WHEN p.TodoIncluido=1 THEN COALESCE(d.Subtotal,d.PrecioUnitario*d.Cantidad) ELSE 0 END) valorIncluido,
            SUM(CASE WHEN p.TodoIncluido=0 THEN COALESCE(d.Subtotal,d.PrecioUnitario*d.Cantidad) ELSE 0 END) valorFueraPlan
        FROM dbo.DetallePedidos d
        JOIN dbo.PedidosRestaurante p ON p.Id=d.PedidoId
        JOIN dbo.EstadosPedido ep ON ep.Id=p.EstadoPedidoId
        JOIN dbo.Platillos pl ON pl.Id=d.PlatilloId
        JOIN dbo.CategoriasPlatillo c ON c.Id=pl.CategoriaId
        WHERE p.FechaPedido>=@desde AND p.FechaPedido<@fin AND ep.Nombre=N'Entregado'
          AND (@cliente IS NULL OR p.ClienteId=@cliente)
        GROUP BY pl.Id,pl.Nombre,c.Nombre
        """;
    internal const string Saldos = """
        SELECT p.Id pagoId,r.Codigo codigo,c.Nombres+N' '+c.Apellidos cliente,
            er.Nombre estado,r.FechaInicio entrada,r.FechaFin salida,
            p.MontoTotal totalActual,p.TotalAbonado abonadoActual,p.Saldo saldoActual
        FROM dbo.Pagos p
        JOIN dbo.Reservaciones r ON r.Id=p.ReservacionId
        JOIN dbo.Clientes c ON c.Id=p.ClienteId
        JOIN dbo.EstadosReservacion er ON er.Id=r.EstadoReservacionId
        WHERE r.FechaInicio<@fin AND r.FechaFin>@desde AND p.Saldo>0 AND p.EstadoPagoId<>4
          AND (@cliente IS NULL OR p.ClienteId=@cliente)
          AND (@estado IS NULL OR r.EstadoReservacionId=@estado)
          AND (@tipo IS NULL OR EXISTS(SELECT 1 FROM dbo.ReservacionHabitaciones rh
              JOIN dbo.Habitaciones h ON h.Id=rh.HabitacionId
              WHERE rh.ReservacionId=r.Id AND h.TipoHabitacionId=@tipo))
        """;
    internal const string Preparacion = """
        SELECT p.Id pedidoId,inicio.fecha inicioPreparacion,listo.fecha listo,
            DATEDIFF(minute,inicio.fecha,listo.fecha) minutosReales,
            (SELECT MAX(pl.TiempoPreparacion) FROM dbo.DetallePedidos d
                JOIN dbo.Platillos pl ON pl.Id=d.PlatilloId WHERE d.PedidoId=p.Id) minutosEstimados
        FROM dbo.PedidosRestaurante p
        JOIN dbo.EstadosPedido ep ON ep.Id=p.EstadoPedidoId
        CROSS APPLY(SELECT MIN(h.Fecha) fecha FROM dbo.HistorialEstadoPedido h
            JOIN dbo.EstadosPedido e ON e.Id=h.EstadoPedidoId
            WHERE h.PedidoId=p.Id AND e.Nombre=N'EnPreparacion') inicio
        CROSS APPLY(SELECT MIN(h.Fecha) fecha FROM dbo.HistorialEstadoPedido h
            JOIN dbo.EstadosPedido e ON e.Id=h.EstadoPedidoId
            WHERE h.PedidoId=p.Id AND e.Nombre=N'Listo') listo
        WHERE listo.fecha>=@desde AND listo.fecha<@fin AND inicio.fecha<=listo.fecha
          AND ep.Nombre<>N'Cancelado' AND (@cliente IS NULL OR p.ClienteId=@cliente)
        """;
    internal const string Alertas = """
        SELECT N'Salida' tipo,r.Id entidadId,r.Codigo codigo,
            N'Salida prevista para hoy o vencida; revisar cuenta y check-out.' mensaje,1 prioridad
        FROM dbo.Reservaciones r WHERE r.EstadoReservacionId=3 AND r.FechaFin<=@hoy
        UNION ALL
        SELECT N'Llegada',r.Id,r.Codigo,N'Llegada confirmada de hoy; falta registrar check-in.',2
        FROM dbo.Reservaciones r WHERE r.EstadoReservacionId=2 AND r.FechaInicio=@hoy
        UNION ALL
        SELECT N'Anticipo',r.Id,r.Codigo,N'Llegada próxima sin anticipo confirmado; revisar reservación.',3
        FROM dbo.Reservaciones r WHERE r.EstadoReservacionId=1 AND r.FechaInicio<=DATEADD(day,1,@hoy)
        UNION ALL
        SELECT N'Pedido',p.Id,N'Pedido #'+CONVERT(nvarchar(20),p.Id),N'Pedido sin finalizar que superó la hora prevista.',4
        FROM dbo.PedidosRestaurante p JOIN dbo.EstadosPedido e ON e.Id=p.EstadoPedidoId
        WHERE e.EsFinal=0 AND COALESCE(p.FechaHoraDeseada,
            DATEADD(minute,COALESCE((SELECT MAX(pl.TiempoPreparacion) FROM dbo.DetallePedidos d
                JOIN dbo.Platillos pl ON pl.Id=d.PlatilloId WHERE d.PedidoId=p.Id),30)+15,p.FechaPedido))<@ahora
        """;
}
