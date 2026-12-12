using Hotel.Dominio.EntidadesTipadas;
using Hotel.Utilitarios;

namespace Hotel.Dominio.InterfazLN;

public interface IPedidoHuespedLN
{
    Task<Respuesta<TPedidoRestaurante>> CrearAsync(
        TPedidoCarrito datos,
        int usuarioId,
        CancellationToken cancellationToken = default);
}
