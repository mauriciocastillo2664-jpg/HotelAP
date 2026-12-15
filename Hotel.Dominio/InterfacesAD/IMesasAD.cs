using Hotel.Dominio.EntidadesTipadas;
using Hotel.Utilitarios;
namespace Hotel.Dominio.InterfacesAD;
public interface IMesasAD
{
    Task<Respuesta<List<TMesaDisponible>>> ActivasAsync(CancellationToken cancellationToken);
    Task<Respuesta<List<TReservacionActivaMesa>>> ReservacionesActivasAsync(DateOnly fecha, CancellationToken cancellationToken);
    Task<Respuesta<int>> ReservarParaReservacionAsync(TReservarMesaPersonal datos, int usuarioId, CancellationToken cancellationToken);
    Task<Respuesta<List<TMesaDisponible>>> DisponiblesAsync(DateTimeOffset inicio, int minutos, int personas, int usuarioId, CancellationToken cancellationToken);
    Task<Respuesta<int>> ReservarAsync(TReservarMesa datos, int usuarioId, CancellationToken cancellationToken);
    Task<Respuesta<List<TReservaMesa>>> ListarAsync(DateOnly fecha, int pagina, int usuarioId, CancellationToken cancellationToken);
    Task<Respuesta<bool>> CambiarAsync(TCambiarReservaMesa datos, int usuarioId, CancellationToken cancellationToken);
}
