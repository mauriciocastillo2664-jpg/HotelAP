using Hotel.Dominio.Entidades;
using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfacesAD;
using Hotel.Dominio.InterfazLN;
using Hotel.Utilitarios;
namespace Hotel.LogicaNegocio.Implementaciones;

public class ReportesPeriodoLN : IReportesPeriodoLN
{
    private readonly IReportesPeriodoAD _datos;
    private readonly IAutorizacionLN _autorizacion;
    private readonly IUnidadTrabajoEF _unidad;
    public ReportesPeriodoLN(IReportesPeriodoAD datos, IAutorizacionLN autorizacion, IUnidadTrabajoEF unidad)
    {
        _datos = datos;
        _autorizacion = autorizacion;
        _unidad = unidad;
    }
    public async Task<Respuesta<TReportePeriodo>> ConsultarAsync(TConsultaReportePeriodo datos, int usuarioId, CancellationToken cancellationToken)
    {
        var error = await ValidarAsync(datos, usuarioId, cancellationToken);
        if (error != null)
        {
            return error;
        }
        return await _datos.ConsultarAsync(datos, false, cancellationToken);
    }
    public async Task<Respuesta<TReportePeriodo>> ExportarAsync(TConsultaReportePeriodo datos, int usuarioId, CancellationToken cancellationToken)
    {
        var error = await ValidarAsync(datos, usuarioId, cancellationToken);
        if (error != null)
        {
            return error;
        }
        var resultado = await _datos.ConsultarAsync(datos, true, cancellationToken);
        if (resultado.Success && resultado.Data != null)
        {
            await _unidad.Repositorio<Auditoria>().InsertarAsync(new Auditoria
            {
                UsuarioId = usuarioId,
                Accion = "ExportarReportePeriodo",
                Entidad = "Reporte",
                Datos = $"Tipo:{datos.Tipo};Desde:{datos.Desde:yyyy-MM-dd};Hasta:{datos.Hasta:yyyy-MM-dd};Filas:{resultado.Data.Filas.Count};Simulados:{datos.IncluirSimulados};Cliente:{datos.ClienteId};TipoHabitacion:{datos.TipoHabitacionId};Estado:{datos.EstadoReservacionId};EstadoHabitacion:{datos.EstadoHabitacionId}",
                FechaUtc = DateTime.UtcNow,
                Resultado = "Exito"
            }, cancellationToken);
            await _unidad.GuardarCambiosAsync(cancellationToken);
        }
        return resultado;
    }
    public async Task<Respuesta<TFiltrosReportePeriodo>> FiltrosAsync(string busqueda, int usuarioId, CancellationToken cancellationToken)
    {
        if (!await _autorizacion.TienePermisoAsync(usuarioId, "Reportes.Ver", cancellationToken))
        {
            return new Respuesta<TFiltrosReportePeriodo>
            {
                Success = false,
                EstadoHttp = 403,
                Error = "No tiene permiso para consultar los filtros de reportes."
            };
        }
        if (busqueda.Length > 100)
        {
            return new Respuesta<TFiltrosReportePeriodo>
            {
                Success = false,
                EstadoHttp = 400,
                Error = "La búsqueda admite hasta 100 caracteres."
            };
        }
        return await _datos.FiltrosAsync(busqueda.Trim(), cancellationToken);
    }

    public async Task<Respuesta<TDashboardHotel>> DashboardAsync(int usuarioId, CancellationToken cancellationToken)
    {
        if (!await _autorizacion.TienePermisoAsync(usuarioId, "Reportes.Ver", cancellationToken))
        {
            return new Respuesta<TDashboardHotel>
            {
                Success = false,
                EstadoHttp = 403,
                Error = "No tiene permiso para consultar los indicadores del hotel."
            };
        }
        return await _datos.DashboardAsync(cancellationToken);
    }
    private async Task<Respuesta<TReportePeriodo>?> ValidarAsync(TConsultaReportePeriodo datos, int usuarioId, CancellationToken cancellationToken)
    {
        if (!await _autorizacion.TienePermisoAsync(usuarioId, "Reportes.Ver", cancellationToken))
        {
            return Error("No tiene permiso para consultar o exportar reportes.", 403);
        }
        if (datos == null || datos.Desde < new DateOnly(1753, 1, 1) || datos.Hasta < datos.Desde || datos.Hasta == DateOnly.MaxValue
            || datos.Hasta.DayNumber - datos.Desde.DayNumber >= 366
            || datos.Pagina < 1 || datos.Pagina > 100000 || datos.TamanoPagina is < 1 or > 100
            || datos.EstadoHabitacionId <= 0 || datos.TipoHabitacionId <= 0 || datos.ClienteId <= 0 || datos.EstadoReservacionId <= 0
            || datos.Tipo is not ("ocupacion" or "reservaciones" or "cobros" or "ventas" or "saldos" or "preparacion"))
        {
            return Error("Elija un período de hasta 366 días y filtros y paginación válidos.", 400);
        }
        if (datos.EstadoHabitacionId.HasValue && datos.Tipo != "ocupacion"
            || datos.IncluirSimulados && datos.Tipo != "cobros"
            || datos.EstadoReservacionId.HasValue && datos.Tipo is not ("reservaciones" or "saldos")
            || datos.TipoHabitacionId.HasValue && datos.Tipo is not ("ocupacion" or "reservaciones" or "saldos")
            || datos.ClienteId.HasValue && datos.Tipo == "ocupacion")
        {
            return Error("Algún filtro no corresponde al reporte seleccionado.", 400);
        }
        return null;
    }
    private static Respuesta<TReportePeriodo> Error(string mensaje, int estado)
    {
        return new Respuesta<TReportePeriodo>
        {
            Success = false,
            Error = mensaje,
            EstadoHttp = estado
        };
    }
}
