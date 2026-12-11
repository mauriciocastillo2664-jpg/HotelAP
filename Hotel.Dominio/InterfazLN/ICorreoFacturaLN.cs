using Hotel.Utilitarios;

namespace Hotel.Dominio.InterfazLN;

public interface ICorreoFacturaLN
{
    // reenvío pedido desde la web; exige Facturas.Ver
    Task<Respuesta<bool>> EnviarAsync(int facturaId, int usuarioId, CancellationToken cancellationToken = default);

    // envío automático tras el check-out o el pago de un pedido; si falla solo se registra en el log
    Task EncolarAsync(int facturaId, int usuarioId, CancellationToken cancellationToken = default);

    Task EncolarPorReservacionAsync(int reservacionId, int usuarioId, CancellationToken cancellationToken = default);
}
