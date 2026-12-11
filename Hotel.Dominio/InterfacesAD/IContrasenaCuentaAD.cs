using Hotel.Utilitarios;

namespace Hotel.Dominio.InterfacesAD;

public interface IContrasenaCuentaAD
{
    Task<Respuesta<bool>> CambiarAsync(
        int usuarioId,
        string actual,
        string nueva,
        CancellationToken cancellationToken = default);

    Task<Respuesta<bool>> SolicitarRecuperacionAsync(
        string identificador,
        CancellationToken cancellationToken = default);

    Task<Respuesta<bool>> RestablecerAsync(
        string identificador,
        string codigo,
        string nueva,
        CancellationToken cancellationToken = default);
}
