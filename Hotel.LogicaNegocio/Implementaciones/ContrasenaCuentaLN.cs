using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfacesAD;
using Hotel.Dominio.InterfazLN;
using Hotel.Utilitarios;

namespace Hotel.LogicaNegocio.Implementaciones;

public class ContrasenaCuentaLN : IContrasenaCuentaLN
{
    private readonly IContrasenaCuentaAD _contrasenas;

    public ContrasenaCuentaLN(IContrasenaCuentaAD contrasenas)
    {
        _contrasenas = contrasenas;
    }

    public async Task<Respuesta<bool>> CambiarAsync(
        int usuarioId,
        TCambiarContrasena datos,
        CancellationToken cancellationToken = default)
    {
        if (usuarioId <= 0)
        {
            return CrearError("La solicitud requiere una identidad autenticada válida.", 401);
        }

        if (datos == null || string.IsNullOrEmpty(datos.ContrasenaActual)
            || datos.ContrasenaActual.Length > 1024)
        {
            return CrearError("Indique su contraseña actual de hasta 1024 caracteres.");
        }

        if (!ContrasenaNuevaValida(datos.NuevaContrasena))
        {
            return CrearError("La nueva contraseña debe tener entre 12 y 128 caracteres.");
        }

        if (string.Equals(datos.ContrasenaActual, datos.NuevaContrasena, StringComparison.Ordinal))
        {
            return CrearError("La nueva contraseña debe ser diferente de la actual.");
        }

        // Las contraseñas conservan exactamente los espacios y caracteres recibidos.
        return await _contrasenas.CambiarAsync(
            usuarioId: usuarioId,
            actual: datos.ContrasenaActual,
            nueva: datos.NuevaContrasena,
            cancellationToken: cancellationToken);
    }

    public async Task<Respuesta<bool>> SolicitarRecuperacionAsync(
        TSolicitarRecuperacion datos,
        CancellationToken cancellationToken = default)
    {
        if (datos == null || string.IsNullOrWhiteSpace(datos.Identificador)
            || datos.Identificador.Length > 150)
        {
            return CrearError("Indique un correo o nombre de usuario de hasta 150 caracteres.");
        }

        // La respuesta del acceso a datos es genérica para cuentas existentes y desconocidas.
        return await _contrasenas.SolicitarRecuperacionAsync(
            identificador: datos.Identificador.Trim(),
            cancellationToken: cancellationToken);
    }

    public async Task<Respuesta<bool>> RestablecerAsync(
        TRestablecerContrasena datos,
        CancellationToken cancellationToken = default)
    {
        if (datos == null || string.IsNullOrWhiteSpace(datos.Identificador) || datos.Identificador.Trim().Length > 150)
        {
            return CrearError("Indique el usuario o correo con el que pidió el código.");
        }

        if (!CodigoValido(datos.Codigo))
        {
            return CrearError("El código tiene 6 dígitos.");
        }

        if (!ContrasenaNuevaValida(datos.NuevaContrasena))
        {
            return CrearError("La nueva contraseña debe tener entre 12 y 128 caracteres.");
        }

        return await _contrasenas.RestablecerAsync(
            identificador: datos.Identificador.Trim(),
            codigo: datos.Codigo,
            nueva: datos.NuevaContrasena,
            cancellationToken: cancellationToken);
    }

    private static bool ContrasenaNuevaValida(string? contrasena)
    {
        return contrasena != null && contrasena.Length >= 12 && contrasena.Length <= 128;
    }

    private static bool CodigoValido(string? codigo)
    {
        return codigo != null && codigo.Length == 6 && codigo.All(char.IsAsciiDigit);
    }

    private static Respuesta<bool> CrearError(string mensaje, int estadoHttp = 400)
    {
        return new Respuesta<bool>
        {
            Success = false,
            Error = mensaje,
            EstadoHttp = estadoHttp
        };
    }
}
