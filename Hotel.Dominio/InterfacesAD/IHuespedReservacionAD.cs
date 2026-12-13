using Hotel.Dominio.EntidadesTipadas;
using Hotel.Utilitarios;

namespace Hotel.Dominio.InterfacesAD;

public interface IHuespedReservacionAD
{
    Task<Respuesta<bool>> GuardarAsync(
        int reservacionId,
        TGuardarAcompanantes datos,
        int usuarioId,
        CancellationToken cancellationToken = default);
}
