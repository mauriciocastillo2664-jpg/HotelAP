using Hotel.Dominio.EntidadesTipadas;
using Hotel.Utilitarios;
namespace Hotel.Dominio.InterfacesAD;
public interface INotificacionesAD
{
    Task<Respuesta<TCentroNotificaciones>> ListarAsync(int usuarioId, int pagina, CancellationToken cancellationToken);
    Task<Respuesta<bool>> LeerAsync(long id, int usuarioId, CancellationToken cancellationToken);
}
