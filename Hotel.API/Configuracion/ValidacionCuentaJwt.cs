using Hotel.Dominio.InterfazLN;
using Microsoft.AspNetCore.Authentication.JwtBearer;

namespace Hotel.API.Configuracion;

public static class ValidacionCuentaJwt
{
    public static async Task ValidarAsync(TokenValidatedContext contexto)
    {
        var identificador = contexto.Principal?.FindFirst("sub")?.Value;
        if (!int.TryParse(identificador, out int usuarioId) || usuarioId <= 0)
        {
            contexto.Fail("La sesión no identifica una cuenta válida.");
            return;
        }

        var autorizacion = contexto.HttpContext.RequestServices.GetRequiredService<IAutorizacionLN>();
        if (!await autorizacion.UsuarioActivoAsync(usuarioId, contexto.HttpContext.RequestAborted))
        {
            contexto.Fail("La cuenta no tiene acceso al sistema.");
        }
    }
}
