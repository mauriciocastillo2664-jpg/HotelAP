using Hotel.AccesoDatos.Contexto;
using Hotel.Dominio.Entidades;
using Hotel.Dominio.InterfacesAD;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace Hotel.AccesoDatos.Implementaciones;

public class CuentaAD : ICuentaAD
{
    private readonly HotelContext _contexto;

    public CuentaAD(HotelContext contexto)
    {
        _contexto = contexto;
    }

    public async Task BloquearIdentificadoresAsync(CancellationToken cancellationToken = default)
    {
        VerificarTransaccion();
        await using var comando = _contexto.Database.GetDbConnection().CreateCommand();
        comando.Transaction = _contexto.Database.CurrentTransaction!.GetDbTransaction();
        comando.CommandText = """
            DECLARE @resultado int;
            EXEC @resultado = sys.sp_getapplock
                @Resource = N'HotelAP.Cuentas.Identificadores',
                @LockMode = N'Exclusive',
                @LockOwner = N'Transaction',
                @LockTimeout = 10000;
            SELECT @resultado;
            """;
        object? resultado = await comando.ExecuteScalarAsync(cancellationToken);
        if (resultado == null || Convert.ToInt32(resultado) < 0)
        {
            throw new DbUpdateConcurrencyException(
                "Otra operación está actualizando cuentas. Vuelva a intentar.");
        }
    }

    public async Task<Usuario?> BloquearUsuarioAsync(
        int usuarioId, CancellationToken cancellationToken = default)
    {
        VerificarTransaccion();
        var usuario = await _contexto.Usuarios
            .FromSqlInterpolated($"SELECT * FROM dbo.Usuarios WITH (UPDLOCK, HOLDLOCK) WHERE Id={usuarioId}")
            .SingleOrDefaultAsync(cancellationToken);

        if (usuario != null)
        {
            if (_contexto.Entry(usuario).State != EntityState.Unchanged)
            {
                throw new InvalidOperationException("La cuenta tiene cambios pendientes antes del bloqueo.");
            }

            await _contexto.Entry(usuario).ReloadAsync(cancellationToken);
        }

        return usuario;
    }

    public async Task<Cliente?> BloquearClienteAsync(
        int clienteId, CancellationToken cancellationToken = default)
    {
        VerificarTransaccion();
        var cliente = await _contexto.Clientes
            .FromSqlInterpolated($"SELECT * FROM dbo.Clientes WITH (UPDLOCK, HOLDLOCK) WHERE Id={clienteId}")
            .SingleOrDefaultAsync(cancellationToken);

        if (cliente != null)
        {
            if (_contexto.Entry(cliente).State != EntityState.Unchanged)
            {
                throw new InvalidOperationException("El cliente tiene cambios pendientes antes del bloqueo.");
            }

            await _contexto.Entry(cliente).ReloadAsync(cancellationToken);
        }

        return cliente;
    }

    private void VerificarTransaccion()
    {
        if (_contexto.Database.CurrentTransaction == null)
        {
            throw new InvalidOperationException("El bloqueo de cuentas requiere una transacción activa.");
        }
    }
}
