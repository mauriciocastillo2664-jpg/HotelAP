using Hotel.Dominio.EntidadesTipadas;
using Hotel.Utilitarios;
namespace Hotel.Dominio.InterfacesAD;
public interface ICalendarioAD
{
    Task<Respuesta<TCalendarioHotel>> ConsultarAsync(DateOnly inicio, DateOnly fin, int pagina, int? tipoId, int usuarioId, CancellationToken cancellationToken);
}
