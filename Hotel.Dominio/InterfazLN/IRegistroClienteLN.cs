using Hotel.Dominio.EntidadesTipadas;
using Hotel.Utilitarios;

namespace Hotel.Dominio.InterfazLN;

public interface IRegistroClienteLN
{
    Task<Respuesta<bool>> RegistrarAsync(
        TRegistroCliente datos,
        CancellationToken cancellationToken = default);

    Task<Respuesta<bool>> ReenviarAsync(
        string email,
        CancellationToken cancellationToken = default);

    Task<Respuesta<List<TTipoIdentificacion>>> TiposIdentificacionAsync(
        CancellationToken cancellationToken = default);
}
