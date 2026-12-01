using Hotel.Dominio.EntidadesTipadas;
using Hotel.Utilitarios;

namespace Hotel.Dominio.InterfazLN;

public interface IAutenticacionLN
{
    Task<Respuesta<TSesionAutenticada>> IniciarSesionAsync(
        TLogin datos,
        CancellationToken cancellationToken = default);

    Task<Respuesta<TSesionAutenticada>> RenovarAsync(
        TRefreshTokenSolicitud datos,
        CancellationToken cancellationToken = default);

    Task<Respuesta<bool>> CerrarSesionAsync(
        TRefreshTokenSolicitud datos,
        CancellationToken cancellationToken = default);
}