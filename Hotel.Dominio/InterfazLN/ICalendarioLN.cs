using Hotel.Dominio.EntidadesTipadas;
using Hotel.Utilitarios;
namespace Hotel.Dominio.InterfazLN;
public interface ICalendarioLN
{
    Task<Respuesta<TCalendarioHotel>> ConsultarAsync(DateOnly inicio, DateOnly fin, int pagina, int? tipoId, int usuarioId, CancellationToken cancellationToken);
}
