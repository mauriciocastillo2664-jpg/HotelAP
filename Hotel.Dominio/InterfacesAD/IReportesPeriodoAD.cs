using Hotel.Dominio.EntidadesTipadas;
using Hotel.Utilitarios;
namespace Hotel.Dominio.InterfacesAD;
public interface IReportesPeriodoAD
{
    Task<Respuesta<TFiltrosReportePeriodo>> FiltrosAsync(string busqueda, CancellationToken cancellationToken);
    Task<Respuesta<TReportePeriodo>> ConsultarAsync(TConsultaReportePeriodo datos, bool exportar, CancellationToken cancellationToken);
    Task<Respuesta<TDashboardHotel>> DashboardAsync(CancellationToken cancellationToken);
}
