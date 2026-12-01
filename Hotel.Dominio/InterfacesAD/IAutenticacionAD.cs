using Hotel.Dominio.EntidadesTipadas;
using Hotel.Utilitarios;

namespace Hotel.Dominio.InterfacesAD;

public interface IAutenticacionAD
{
    Task<Respuesta<TSesionAutenticada>> IniciarSesionAsync(
        string identificador,
        string contrasena,
        CancellationToken cancellationToken = default);

    Task<Respuesta<TSesionAutenticada>> RenovarAsync(
        string refreshToken,
        CancellationToken cancellationToken = default);

    Task<Respuesta<bool>> CerrarSesionAsync(
        string refreshToken,
        CancellationToken cancellationToken = default);
}
