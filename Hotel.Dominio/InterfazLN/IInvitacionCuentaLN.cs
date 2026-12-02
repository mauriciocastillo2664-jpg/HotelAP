using Hotel.Dominio.EntidadesTipadas;
using Hotel.Utilitarios;

namespace Hotel.Dominio.InterfazLN;

public interface IInvitacionCuentaLN
{
    Task<Respuesta<bool>> AceptarAsync(
        TAceptarInvitacion datos,
        CancellationToken cancellationToken = default);

    Task<Respuesta<bool>> ReenviarAsync(
        int responsableId,
        int usuarioId,
        CancellationToken cancellationToken = default);
}
