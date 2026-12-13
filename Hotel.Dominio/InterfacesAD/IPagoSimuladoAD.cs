using Hotel.Dominio.EntidadesTipadas;
using Hotel.Utilitarios;

namespace Hotel.Dominio.InterfacesAD;

public interface IPagoSimuladoAD
{
    Task<Respuesta<TComprobantePagoSimulado>> PagarAnticipoAsync(
        TPagoSimulado datos,
        int usuarioId,
        CancellationToken cancellationToken = default);
    Task<Respuesta<TComprobantePagoSimulado>> PagarSaldoAsync(
        TPagoSimulado datos, int usuarioId, CancellationToken cancellationToken = default);

    Task<Respuesta<TComprobantePagoSimulado>> PagarPedidoAsync(
        TPagoPedidoSimulado datos, int usuarioId, CancellationToken cancellationToken = default);
}
