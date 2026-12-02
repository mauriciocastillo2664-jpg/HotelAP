using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfacesAD;
using Hotel.Dominio.InterfazLN;
using Hotel.Utilitarios;

namespace Hotel.LogicaNegocio.Implementaciones;

public class InvitacionCuentaLN : IInvitacionCuentaLN
{
    private readonly IInvitacionCuentaAD _invitaciones;

    public InvitacionCuentaLN(IInvitacionCuentaAD invitaciones)
    {
        _invitaciones = invitaciones;
    }

    public Task<Respuesta<bool>> AceptarAsync(
        TAceptarInvitacion datos,
        CancellationToken cancellationToken = default)
    {
        if (datos == null || !TokenValido(datos.Token))
        {
            return Task.FromResult(Rechazar("El enlace de invitación no es válido o ya venció.", 400));
        }

        if (datos.NuevaContrasena == null || datos.NuevaContrasena.Length < 12
            || datos.NuevaContrasena.Length > 128)
        {
            return Task.FromResult(Rechazar("La contraseña debe tener entre 12 y 128 caracteres.", 400));
        }

        // La contraseña conserva sus espacios exactamente como los eligió la persona.
        return _invitaciones.AceptarAsync(datos.Token, datos.NuevaContrasena, cancellationToken);
    }

    public Task<Respuesta<bool>> ReenviarAsync(
        int responsableId,
        int usuarioId,
        CancellationToken cancellationToken = default)
    {
        if (responsableId <= 0)
        {
            return Task.FromResult(Rechazar("Se requiere una identidad autenticada válida.", 401));
        }

        if (usuarioId <= 0)
        {
            return Task.FromResult(Rechazar("El identificador de la cuenta debe ser positivo.", 400));
        }

        // Acceso a datos vuelve a validar el permiso dentro de la transacción y del bloqueo.
        return _invitaciones.ReenviarAsync(responsableId, usuarioId, cancellationToken);
    }

    private static bool TokenValido(string? token)
    {
        if (string.IsNullOrEmpty(token) || token.Length < 43 || token.Length > 512)
        {
            return false;
        }

        foreach (char caracter in token)
        {
            if (!char.IsAsciiLetterOrDigit(caracter) && caracter != '-' && caracter != '_')
            {
                return false;
            }
        }

        return true;
    }

    private static Respuesta<bool> Rechazar(string mensaje, int estadoHttp)
    {
        return new Respuesta<bool>
        {
            Success = false,
            Error = mensaje,
            EstadoHttp = estadoHttp
        };
    }
}
