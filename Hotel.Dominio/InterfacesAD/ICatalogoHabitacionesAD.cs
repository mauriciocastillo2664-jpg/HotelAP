using Hotel.Dominio.EntidadesTipadas;
using Hotel.Utilitarios;

namespace Hotel.Dominio.InterfacesAD;

public interface ICatalogoHabitacionesAD
{
    Task<Respuesta<TFiltrosCatalogoHabitaciones>> FiltrosAsync(CancellationToken cancellationToken = default);
    Task<Respuesta<TPaginaCatalogoHabitaciones>> BuscarAsync(TConsultaCatalogoHabitaciones datos, CancellationToken cancellationToken = default);
    Task<Respuesta<TDetalleHabitacionCatalogo>> DetalleAsync(int id, CancellationToken cancellationToken = default);
}
