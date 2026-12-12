using Hotel.Dominio.EntidadesTipadas;
using Hotel.Utilitarios;

namespace Hotel.Dominio.InterfacesAD;

public interface IPagoSimuladoAD
{
    Task<Respuesta<TComprobantePagoSimulado>> PagarAnticipoAsync(
        TPagoSimulado datos,
        int usuarioId,
        CancellationToken cancellationToken = default);
}
