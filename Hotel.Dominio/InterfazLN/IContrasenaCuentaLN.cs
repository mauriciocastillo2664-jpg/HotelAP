using Hotel.Dominio.EntidadesTipadas;
using Hotel.Utilitarios;

namespace Hotel.Dominio.InterfazLN;

public interface IContrasenaCuentaLN
{
    Task<Respuesta<bool>> CambiarAsync(
        int usuarioId,
        TCambiarContrasena datos,
        CancellationToken cancellationToken = default);

    Task<Respuesta<bool>> SolicitarRecuperacionAsync(
        TSolicitarRecuperacion datos,
        CancellationToken cancellationToken = default);

    Task<Respuesta<bool>> RestablecerAsync(
        TRestablecerContrasena datos,
        CancellationToken cancellationToken = default);
}
