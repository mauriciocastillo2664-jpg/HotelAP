using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfacesAD;
using Hotel.Dominio.InterfazLN;
using Hotel.Utilitarios;
namespace Hotel.LogicaNegocio.Implementaciones;

public class NotificacionesLN : INotificacionesLN
{
    private readonly INotificacionesAD _datos;
    private readonly IAutorizacionLN _autorizacion;
    public NotificacionesLN(INotificacionesAD datos,IAutorizacionLN autorizacion)
    {
        _datos=datos;
        _autorizacion=autorizacion;
    }
    public async Task<Respuesta<TCentroNotificaciones>> ListarAsync(int usuarioId, int pagina, CancellationToken cancellationToken)
    {
        if (!await _autorizacion.UsuarioActivoAsync(usuarioId, cancellationToken))
        {
            return Error<TCentroNotificaciones>("La cuenta no está activa.",403);
        }
        if (pagina<1 || pagina>100000)
        {
            return Error<TCentroNotificaciones>("Página inválida.",400);
        }
        return await _datos.ListarAsync(usuarioId,pagina,cancellationToken);
    }
    public async Task<Respuesta<bool>> LeerAsync(long id,int usuarioId,CancellationToken cancellationToken)
    {
        if (!await _autorizacion.UsuarioActivoAsync(usuarioId,cancellationToken))
        {
            return Error<bool>("La cuenta no está activa.",403);
        }
        if (id<=0)
        {
            return Error<bool>("Identificador inválido.",400);
        }
        return await _datos.LeerAsync(id,usuarioId,cancellationToken);
    }
    private static Respuesta<T> Error<T>(string mensaje,int estado)
    {
        return new Respuesta<T>
        {
            Success = false,
            Error = mensaje,
            EstadoHttp = estado
        };
    }
}
