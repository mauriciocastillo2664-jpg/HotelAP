using Hotel.Dominio.Entidades;

namespace Hotel.Dominio.InterfacesAD;

public interface ICuentaAD
{
    Task BloquearIdentificadoresAsync(CancellationToken cancellationToken = default);

    Task<Usuario?> BloquearUsuarioAsync(int usuarioId, CancellationToken cancellationToken = default);

    Task<Cliente?> BloquearClienteAsync(int clienteId, CancellationToken cancellationToken = default);
}
