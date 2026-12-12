using Hotel.Dominio.EntidadesTipadas;
using Hotel.Utilitarios;

namespace Hotel.Dominio.InterfacesAD;

public interface IPedidoHuespedAD
{
    Task<Respuesta<int>> CrearAsync(
        TCrearPedido datos,
        IReadOnlyList<TPlatilloCarrito> platillos,
        Guid solicitudId,
        int usuarioId,
        CancellationToken cancellationToken = default);
}
