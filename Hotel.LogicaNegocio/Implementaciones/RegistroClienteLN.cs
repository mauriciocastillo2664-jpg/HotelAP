using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfacesAD;
using Hotel.Dominio.InterfazLN;
using Hotel.Utilitarios;
using System.Net.Mail;

namespace Hotel.LogicaNegocio.Implementaciones;

public class RegistroClienteLN : IRegistroClienteLN
{
    private readonly IRegistroClienteAD _registro;

    public RegistroClienteLN(IRegistroClienteAD registro)
    {
        _registro = registro;
    }

    public Task<Respuesta<bool>> RegistrarAsync(
        TRegistroCliente datos,
        CancellationToken cancellationToken = default)
    {
        if (datos == null || datos.TipoIdentificacionId <= 0
            || !TextoValido(datos.NumeroIdentificacion, 30)
            || !TextoValido(datos.NombreUsuario, 50)
            || !TextoValido(datos.Nombres, 100)
            || !TextoValido(datos.Apellidos, 100)
            || !CorreoValido(datos.Email)
            || datos.Telefono?.Trim().Length > 20)
        {
            return Task.FromResult(Rechazar("Revise la identificación, el usuario, los nombres y el correo electrónico.", 400));
        }

        datos.NumeroIdentificacion = datos.NumeroIdentificacion.Trim();
        datos.NombreUsuario = datos.NombreUsuario.Trim();
        datos.Nombres = datos.Nombres.Trim();
        datos.Apellidos = datos.Apellidos.Trim();
        datos.Email = datos.Email.Trim().ToLowerInvariant();
        datos.Telefono = string.IsNullOrWhiteSpace(datos.Telefono) ? null : datos.Telefono.Trim();
        return _registro.RegistrarAsync(datos, cancellationToken);
    }

    public Task<Respuesta<bool>> ReenviarAsync(string email, CancellationToken cancellationToken = default)
    {
        if (!CorreoValido(email))
        {
            return Task.FromResult(Rechazar("Indique un correo electrónico válido.", 400));
        }
        return _registro.ReenviarAsync(email.Trim().ToLowerInvariant(), cancellationToken);
    }

    public Task<Respuesta<List<TTipoIdentificacion>>> TiposIdentificacionAsync(
        CancellationToken cancellationToken = default)
    {
        return _registro.TiposIdentificacionAsync(cancellationToken);
    }

    private static bool TextoValido(string? texto, int maximo)
    {
        return !string.IsNullOrWhiteSpace(texto) && texto.Trim().Length <= maximo;
    }

    private static bool CorreoValido(string? email)
    {
        return TextoValido(email, 150)
            && MailAddress.TryCreate(email!.Trim(), out var correo)
            && string.Equals(correo.Address, email.Trim(), StringComparison.OrdinalIgnoreCase);
    }

    private static Respuesta<bool> Rechazar(string mensaje, int estadoHttp)
    {
        return new Respuesta<bool> { Success = false, Error = mensaje, EstadoHttp = estadoHttp };
    }
}
