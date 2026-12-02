using Hotel.Utilitarios;

namespace Hotel.Dominio.InterfacesAD;

public interface IInvitacionCuentaAD
{
    bool EstaConfigurada { get; }

    string CrearHashInicial();

    // La cuenta y el envío se preparan dentro de la misma transacción del alta.
    Task PrepararEnvioAsync(
        int usuarioId,
        int responsableId,
        CancellationToken cancellationToken = default);

    Task<Respuesta<bool>> ReenviarAsync(
        int responsableId,
        int usuarioId,
        CancellationToken cancellationToken = default);

    Task<Respuesta<bool>> AceptarAsync(
        string token,
        string nueva,
        CancellationToken cancellationToken = default);
}
