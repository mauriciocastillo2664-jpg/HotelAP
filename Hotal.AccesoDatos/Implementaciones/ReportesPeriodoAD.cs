using Hotel.AccesoDatos.Contexto;
using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfacesAD;
using Hotel.Utilitarios;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using System.Data;
using System.Text.Json;

namespace Hotel.AccesoDatos.Implementaciones;

public class ReportesPeriodoAD : IReportesPeriodoAD
{
    private const int LimiteExcel = 10000;
    private readonly HotelContext _contexto;
    private readonly string _cadena;
    private static readonly JsonSerializerOptions JsonWeb = new(JsonSerializerDefaults.Web);

    public ReportesPeriodoAD(HotelContext contexto)
    {
        _contexto = contexto;
        _cadena = contexto.Database.GetConnectionString()
            ?? throw new InvalidOperationException("Falta configurar HotelBD.");
    }

    public async Task<Respuesta<TReportePeriodo>> ConsultarAsync(
        TConsultaReportePeriodo datos, bool exportar, CancellationToken cancellationToken)
    {
        var reporte = PrepararReporte(datos);
        if (datos.Tipo == "cobros")
        {
            return await ConsultarCobrosAsync(datos, reporte, exportar, cancellationToken);
        }

        var (consulta, orden) = datos.Tipo switch
        {
            "ocupacion" => (ConsultasReportePeriodo.Ocupacion, "fecha,tipo,estadoActual"),
            "reservaciones" => (ConsultasReportePeriodo.Reservaciones, "entrada,id"),
            "ventas" => (ConsultasReportePeriodo.Ventas, "cantidad DESC,id"),
            "saldos" => (ConsultasReportePeriodo.Saldos, "saldoActual DESC,pagoId"),
            "preparacion" => (ConsultasReportePeriodo.Preparacion, "listo,pedidoId"),
            _ => throw new ArgumentException("Tipo de reporte no válido.")
        };
        await using var conexion = new SqlConnection(_cadena);
        await conexion.OpenAsync(cancellationToken);
        await using (var contar = CrearComando($"SELECT COUNT(*) FROM ({consulta}) q", conexion, datos))
        {
            reporte.TotalRegistros = Convert.ToInt32(await contar.ExecuteScalarAsync(cancellationToken));
        }
        if (exportar && reporte.TotalRegistros > LimiteExcel)
        {
            return ExcesoExcel();
        }
        int salto = exportar ? 0 : (datos.Pagina - 1) * datos.TamanoPagina;
        int cantidad = exportar ? LimiteExcel + 1 : datos.TamanoPagina;
        string sql = $"""
            SELECT (SELECT * FROM ({consulta}) q ORDER BY {orden}
            OFFSET @salto ROWS FETCH NEXT @cantidad ROWS ONLY FOR JSON PATH);
            """;
        await using var comando = CrearComando(sql, conexion, datos);
        comando.Parameters.AddWithValue("@salto", salto);
        comando.Parameters.AddWithValue("@cantidad", cantidad);
        object? contenido = await comando.ExecuteScalarAsync(cancellationToken);
        reporte.Filas = contenido is string json
            ? JsonSerializer.Deserialize<List<Dictionary<string, JsonElement>>>(json, JsonWeb) ?? [] : [];
        if (exportar && reporte.Filas.Count > LimiteExcel)
        {
            return ExcesoExcel();
        }
        if (exportar)
        {
            reporte.Pagina = 1;
            reporte.TamanoPagina = reporte.Filas.Count;
            reporte.TotalRegistros = reporte.Filas.Count;
        }
        return new Respuesta<TReportePeriodo> { Data = reporte };
    }

    private async Task<Respuesta<TReportePeriodo>> ConsultarCobrosAsync(
        TConsultaReportePeriodo datos, TReportePeriodo reporte, bool exportar, CancellationToken cancellationToken)
    {
        DateTime desde = datos.Desde.ToDateTime(TimeOnly.MinValue);
        DateTime fin = datos.Hasta.AddDays(1).ToDateTime(TimeOnly.MinValue);
        var abonos = _contexto.Abonos.AsNoTracking()
            .Where(a => a.Estado == "Confirmado" && a.FechaAbono >= desde && a.FechaAbono < fin);
        if (!datos.IncluirSimulados)
        {
            abonos = abonos.Where(a => a.MetodoPago.Nombre != "Pago simulado"
                && (a.Referencia == null || !a.Referencia.StartsWith("SIM-")));
        }
        if (datos.ClienteId.HasValue)
        {
            abonos = abonos.Where(a => a.Pago.ClienteId == datos.ClienteId.Value);
        }
        // GroupBy, Sum y Count se ejecutan en SQL. No se traen todos los abonos a memoria.
        var grupos = abonos.GroupBy(a => new
        {
            Fecha = a.FechaAbono.Date,
            Metodo = a.MetodoPago.Nombre == "Pago simulado" ? "Tarjeta (app)" : a.MetodoPago.Nombre,
            Origen = a.Pago.ReservacionId.HasValue ? "Hospedaje" : "Restaurante"
        }).Select(grupo => new
        {
            Fecha = grupo.Key.Fecha,
            Metodo = grupo.Key.Metodo,
            Origen = grupo.Key.Origen,
            CantidadAbonos = grupo.Count(),
            Total = grupo.Sum(a => a.Monto)
        });
        reporte.TotalRegistros = await grupos.CountAsync(cancellationToken);
        if (exportar && reporte.TotalRegistros > LimiteExcel)
        {
            return ExcesoExcel();
        }
        var pagina = await grupos.OrderBy(g => g.Fecha).ThenBy(g => g.Metodo).ThenBy(g => g.Origen)
            .Skip(exportar ? 0 : (datos.Pagina - 1) * datos.TamanoPagina)
            .Take(exportar ? LimiteExcel + 1 : datos.TamanoPagina)
            .ToListAsync(cancellationToken);
        var json = JsonSerializer.SerializeToElement(pagina, JsonWeb);
        reporte.Filas = json.Deserialize<List<Dictionary<string, JsonElement>>>(JsonWeb) ?? [];
        if (exportar && reporte.Filas.Count > LimiteExcel)
        {
            return ExcesoExcel();
        }
        if (exportar)
        {
            reporte.Pagina = 1;
            reporte.TamanoPagina = reporte.Filas.Count;
            reporte.TotalRegistros = reporte.Filas.Count;
        }
        return new Respuesta<TReportePeriodo> { Data = reporte };
    }

    private static SqlCommand CrearComando(string sql, SqlConnection conexion, TConsultaReportePeriodo datos)
    {
        var comando = new SqlCommand(sql, conexion);
        comando.Parameters.Add("@desde", SqlDbType.Date).Value = datos.Desde.ToDateTime(TimeOnly.MinValue);
        comando.Parameters.Add("@fin", SqlDbType.Date).Value = datos.Hasta.AddDays(1).ToDateTime(TimeOnly.MinValue);
        comando.Parameters.Add("@hoy", SqlDbType.Date).Value = DateTimeOffset.UtcNow.ToOffset(TimeSpan.FromHours(-6)).Date;
        comando.Parameters.Add("@estadoHabitacion", SqlDbType.Int).Value = (object?)datos.EstadoHabitacionId ?? DBNull.Value;
        comando.Parameters.Add("@tipo", SqlDbType.Int).Value = (object?)datos.TipoHabitacionId ?? DBNull.Value;
        comando.Parameters.Add("@cliente", SqlDbType.Int).Value = (object?)datos.ClienteId ?? DBNull.Value;
        comando.Parameters.Add("@estado", SqlDbType.Int).Value = (object?)datos.EstadoReservacionId ?? DBNull.Value;
        return comando;
    }

    private static TReportePeriodo PrepararReporte(TConsultaReportePeriodo datos)
    {
        var reporte = new TReportePeriodo
        {
            Tipo = datos.Tipo,
            Desde = datos.Desde,
            Hasta = datos.Hasta,
            Pagina = datos.Pagina,
            TamanoPagina = datos.TamanoPagina,
            IncluyeSimulados = datos.Tipo == "cobros" && datos.IncluirSimulados,
            GeneradoUtc = DateTimeOffset.UtcNow
        };
        void Columna(string clave, string titulo, string tipo = "texto")
        {
            reporte.Columnas.Add(new TColumnaReportePeriodo { Clave = clave, Titulo = titulo, Tipo = tipo });
        }
        switch (datos.Tipo)
        {
            case "ocupacion":
                reporte.Titulo = "Ocupación por día y tipo";
                reporte.Descripcion = "Noches ocupadas según estadías reales hasta hoy. Reservadas: reservas vigentes. Agrupación por tipo y estado actual; el inventario activo y los estados no reconstruyen un inventario histórico.";
                Columna("fecha", "Fecha", "fecha");
                Columna("tipo", "Tipo");
                Columna("estadoActual", "Estado actual");
                Columna("habitacionesActivas", "Habitaciones activas", "entero");
                Columna("nochesOcupadas", "Noches ocupadas", "entero");
                Columna("habitacionesReservadas", "Habitaciones reservadas", "entero");
                Columna("porcentajeOcupacion", "Ocupación (%)", "numero");
                break;
            case "reservaciones":
                reporte.Titulo = "Reservaciones del período";
                reporte.Descripcion = "Reservaciones que intersectan las fechas elegidas. El total corresponde a la reserva completa; no representa cobros recibidos durante el período.";
                Columna("codigo", "Código");
                Columna("cliente", "Cliente");
                Columna("entrada", "Entrada", "fecha");
                Columna("salida", "Salida", "fecha");
                Columna("estado", "Estado");
                Columna("totalReserva", "Total de reserva (CRC)", "moneda");
                Columna("anticipoRequerido", "Anticipo requerido (CRC)", "moneda");
                break;
            case "cobros":
                reporte.Titulo = "Cobros registrados por día";
                reporte.Descripcion = "Abonos actualmente confirmados por fecha de registro. Los reversados se excluyen. "
                    + (datos.IncluirSimulados ? "Incluye pagos realizados desde la app." : "Excluye pagos realizados desde la app.");
                Columna("fecha", "Fecha", "fecha");
                Columna("metodo", "Método");
                Columna("origen", "Origen");
                Columna("cantidadAbonos", "Abonos", "entero");
                Columna("total", "Total (CRC)", "moneda");
                break;
            case "ventas":
                reporte.Titulo = "Platillos de pedidos entregados";
                reporte.Descripcion = "Pedidos entregados creados en el período. Separa unidades y valor de catálogo cubiertos por todo incluido y fuera del plan, antes de impuestos, descuentos y recargos. Los pagos registrados se consultan en Cobros.";
                Columna("platillo", "Platillo");
                Columna("categoria", "Categoría");
                Columna("cantidad", "Unidades", "entero");
                Columna("pedidos", "Pedidos", "entero");
                Columna("subtotalPlatillos", "Valor de catálogo total (CRC)", "moneda");
                Columna("cantidadIncluida", "Unidades todo incluido", "entero");
                Columna("valorIncluido", "Valor cubierto por el plan (CRC)", "moneda");
                Columna("cantidadFueraPlan", "Unidades fuera del plan", "entero");
                Columna("valorFueraPlan", "Valor fuera del plan (CRC)", "moneda");
                break;
            case "saldos":
                reporte.Titulo = "Saldos pendientes actuales";
                reporte.Descripcion = "Cuentas actuales de reservas que intersectan el período. Los importes incluyen cambios y abonos registrados hasta ahora; no reconstruyen un saldo histórico al cierre.";
                Columna("codigo", "Código");
                Columna("cliente", "Cliente");
                Columna("estado", "Estado");
                Columna("entrada", "Entrada", "fecha");
                Columna("salida", "Salida", "fecha");
                Columna("totalActual", "Total actual (CRC)", "moneda");
                Columna("abonadoActual", "Abonado actual (CRC)", "moneda");
                Columna("saldoActual", "Saldo actual (CRC)", "moneda");
                break;
            case "preparacion":
                reporte.Titulo = "Tiempos de preparación";
                reporte.Descripcion = "Pedidos que pasaron a Listo en el período, excluyendo cancelados. Minutos desde En preparación hasta Listo; estimación según el menú actual.";
                Columna("pedidoId", "Pedido", "entero");
                Columna("inicioPreparacion", "En preparación", "fechaHora");
                Columna("listo", "Listo", "fechaHora");
                Columna("minutosReales", "Minutos reales", "entero");
                Columna("minutosEstimados", "Minutos estimados", "entero");
                break;
        }
        return reporte;
    }

    private static Respuesta<TReportePeriodo> ExcesoExcel()
    {
        return new Respuesta<TReportePeriodo>
        {
            Success = false,
            EstadoHttp = 400,
            Error = "La exportación supera 10 000 filas. Reduzca el período o agregue filtros; no se exportaron datos parciales."
        };
    }

    public async Task<Respuesta<TFiltrosReportePeriodo>> FiltrosAsync(string busqueda, CancellationToken cancellationToken)
    {
        var clientes = _contexto.Clientes.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(busqueda))
        {
            clientes = clientes.Where(c => (c.Nombres + " " + c.Apellidos).Contains(busqueda)
                || c.Email.Contains(busqueda) || c.NumeroIdentificacion.Contains(busqueda));
        }
        var filtros = new TFiltrosReportePeriodo
        {
            TiposHabitacion = await _contexto.TiposHabitacion.AsNoTracking().OrderBy(t => t.Nombre)
                .Select(t => new TElementoFiltroReporte { Id = t.Id, Nombre = t.Nombre }).ToListAsync(cancellationToken),
            EstadosHabitacion = await _contexto.EstadosHabitacion.AsNoTracking().OrderBy(e => e.Id)
                .Select(e => new TElementoFiltroReporte { Id = e.Id, Nombre = e.Nombre }).ToListAsync(cancellationToken),
            EstadosReservacion = await _contexto.EstadosReservacion.AsNoTracking().OrderBy(e => e.Id)
                .Select(e => new TElementoFiltroReporte { Id = e.Id, Nombre = e.Nombre }).ToListAsync(cancellationToken),
            TotalClientes = await clientes.CountAsync(cancellationToken),
            Clientes = await clientes.OrderBy(c => c.Nombres).ThenBy(c => c.Apellidos).ThenBy(c => c.Id).Take(50)
                .Select(c => new TElementoFiltroReporte { Id = c.Id, Nombre = c.Nombres + " " + c.Apellidos + " · " + c.NumeroIdentificacion })
                .ToListAsync(cancellationToken)
        };
        return new Respuesta<TFiltrosReportePeriodo> { Data = filtros };
    }

    public async Task<Respuesta<TDashboardHotel>> DashboardAsync(CancellationToken cancellationToken)
    {
        DateTimeOffset ahoraUtc = DateTimeOffset.UtcNow;
        DateTime ahora = ahoraUtc.ToOffset(TimeSpan.FromHours(-6)).DateTime;
        string alertas = ConsultasReportePeriodo.Alertas;
        string sql = $"""
            SELECT (SELECT CONVERT(date,@hoy) fecha,
            (SELECT COUNT(*) FROM dbo.Habitaciones WHERE Activo=1) habitacionesActivas,
            (SELECT COUNT(DISTINCT rh.HabitacionId) FROM dbo.Estadias e
                JOIN dbo.ReservacionHabitaciones rh ON rh.ReservacionId=e.ReservacionId
                JOIN dbo.Habitaciones h ON h.Id=rh.HabitacionId
                WHERE e.CheckOutReal IS NULL AND e.CheckInReal<=@ahora AND h.Activo=1) habitacionesOcupadas,
            (SELECT COUNT(*) FROM dbo.Reservaciones WHERE EstadoReservacionId=2 AND FechaInicio=@hoy) llegadasPendientes,
            (SELECT COUNT(*) FROM dbo.Reservaciones WHERE EstadoReservacionId=3 AND FechaFin<=@hoy) salidasPendientes,
            (SELECT COUNT(*) FROM dbo.PedidosRestaurante p JOIN dbo.EstadosPedido e ON e.Id=p.EstadoPedidoId WHERE e.EsFinal=0) pedidosPendientes,
            (SELECT COUNT(*) FROM ({alertas}) q WHERE q.tipo=N'Pedido') pedidosConDemora,
            (SELECT COALESCE(SUM(a.Monto),0) FROM dbo.Abonos a JOIN dbo.MetodosPago m ON m.Id=a.MetodoPagoId
                WHERE a.Estado=N'Confirmado' AND a.FechaAbono>=@hoy AND a.FechaAbono<DATEADD(day,1,@hoy)
                AND m.Nombre<>N'Pago simulado' AND (a.Referencia IS NULL OR a.Referencia NOT LIKE N'SIM-%')) cobrosRegistradosHoy,
            (SELECT COALESCE(SUM(a.Monto),0) FROM dbo.Abonos a JOIN dbo.MetodosPago m ON m.Id=a.MetodoPagoId
                WHERE a.Estado=N'Confirmado' AND a.FechaAbono>=@hoy AND a.FechaAbono<DATEADD(day,1,@hoy)
                AND (m.Nombre=N'Pago simulado' OR a.Referencia LIKE N'SIM-%')) cobrosSimuladosHoy,
            (SELECT COALESCE(SUM(Saldo),0) FROM dbo.Pagos WHERE Saldo>0 AND EstadoPagoId<>4) saldoPendienteActual,
            (SELECT COUNT(*) FROM ({alertas}) q) totalAlertas,
            JSON_QUERY((SELECT TOP(10) tipo,entidadId,codigo,mensaje FROM ({alertas}) q
                ORDER BY prioridad,entidadId FOR JSON PATH)) alertas
            FOR JSON PATH,WITHOUT_ARRAY_WRAPPER);
            """;
        await using var conexion = new SqlConnection(_cadena);
        await conexion.OpenAsync(cancellationToken);
        await using var comando = new SqlCommand(sql, conexion);
        comando.Parameters.Add("@hoy", SqlDbType.Date).Value = ahora.Date;
        comando.Parameters.Add("@ahora", SqlDbType.DateTime2).Value = ahora;
        string json = Convert.ToString(await comando.ExecuteScalarAsync(cancellationToken)) ?? "{}";
        var datos = JsonSerializer.Deserialize<TDashboardHotel>(json, JsonWeb) ?? new TDashboardHotel();
        datos.ActualizadoUtc = ahoraUtc;
        return new Respuesta<TDashboardHotel> { Data = datos };
    }
}
