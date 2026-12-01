using Hotel.Dominio.EntidadesTipadas;
using Hotel.Utilitarios;

namespace Hotel.Dominio.InterfazLN;

public interface IPerfilLN
{
    Task<Respuesta<TPerfil>> ObtenerAsync(
        int usuarioId,
        CancellationToken cancellationToken = default);

    Task<Respuesta<TPerfil>> ActualizarAsync(
        int usuarioId,
        TActualizarPerfil datos,
        CancellationToken cancellationToken = default);
}
