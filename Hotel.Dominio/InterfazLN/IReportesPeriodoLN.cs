using Hotel.Dominio.EntidadesTipadas;
using Hotel.Utilitarios;
namespace Hotel.Dominio.InterfazLN;
public interface IReportesPeriodoLN
{
    Task<Respuesta<TReportePeriodo>> ConsultarAsync(TConsultaReportePeriodo datos, int usuarioId, CancellationToken cancellationToken);
    Task<Respuesta<TReportePeriodo>> ExportarAsync(TConsultaReportePeriodo datos, int usuarioId, CancellationToken cancellationToken);
    Task<Respuesta<TFiltrosReportePeriodo>> FiltrosAsync(string busqueda, int usuarioId, CancellationToken cancellationToken);
    Task<Respuesta<TDashboardHotel>> DashboardAsync(int usuarioId, CancellationToken cancellationToken);
}
