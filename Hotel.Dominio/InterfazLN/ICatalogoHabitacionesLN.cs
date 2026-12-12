using Hotel.Dominio.EntidadesTipadas;
using Hotel.Utilitarios;

namespace Hotel.Dominio.InterfazLN;

public interface ICatalogoHabitacionesLN
{
    Task<Respuesta<TFiltrosCatalogoHabitaciones>> FiltrosAsync(int usuarioId, CancellationToken cancellationToken = default);
    Task<Respuesta<TPaginaCatalogoHabitaciones>> BuscarAsync(TConsultaCatalogoHabitaciones datos, int usuarioId, CancellationToken cancellationToken = default);
    Task<Respuesta<TDetalleHabitacionCatalogo>> DetalleAsync(int id, int usuarioId, CancellationToken cancellationToken = default);
}
