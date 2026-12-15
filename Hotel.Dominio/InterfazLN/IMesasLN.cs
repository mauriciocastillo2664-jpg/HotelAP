using Hotel.Dominio.EntidadesTipadas;
using Hotel.Utilitarios;
namespace Hotel.Dominio.InterfazLN;
public interface IMesasLN
{
    Task<Respuesta<List<TMesaDisponible>>> ActivasAsync(int usuarioId, CancellationToken cancellationToken);
    Task<Respuesta<List<TReservacionActivaMesa>>> ReservacionesActivasAsync(DateOnly fecha, int usuarioId, CancellationToken cancellationToken);
    Task<Respuesta<int>> ReservarParaReservacionAsync(TReservarMesaPersonal datos, int usuarioId, CancellationToken cancellationToken);
    Task<Respuesta<List<TMesaDisponible>>> DisponiblesAsync(DateTimeOffset inicio, int minutos, int personas, int usuarioId, CancellationToken cancellationToken);
    Task<Respuesta<int>> ReservarAsync(TReservarMesa datos, int usuarioId, CancellationToken cancellationToken);
    Task<Respuesta<List<TReservaMesa>>> ListarAsync(DateOnly fecha, int pagina, int usuarioId, CancellationToken cancellationToken);
    Task<Respuesta<bool>> CambiarAsync(TCambiarReservaMesa datos, int usuarioId, CancellationToken cancellationToken);
}
