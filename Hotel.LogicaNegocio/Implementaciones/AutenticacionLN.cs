using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfacesAD;
using Hotel.Dominio.InterfazLN;
using Hotel.Utilitarios;

namespace Hotel.LogicaNegocio.Implementaciones;

public class AutenticacionLN : IAutenticacionLN
{
    private readonly IAutenticacionAD _autenticacionAD;

    public AutenticacionLN(IAutenticacionAD autenticacionAD)
    {
        _autenticacionAD = autenticacionAD;
    }

    public async Task<Respuesta<TSesionAutenticada>> IniciarSesionAsync(
        TLogin datos,
        CancellationToken cancellationToken = default)
    {
        if (datos == null || string.IsNullOrWhiteSpace(datos.Identificador))
        {
            return CrearError<TSesionAutenticada>("Indique su correo o nombre de usuario.");
        }

        if (datos.Identificador.Length > 150)
        {
            return CrearError<TSesionAutenticada>("El identificador admite hasta 150 caracteres.");
        }

        if (string.IsNullOrEmpty(datos.Contrasena) || datos.Contrasena.Length > 1024)
        {
            return CrearError<TSesionAutenticada>("Indique una contraseña de hasta 1024 caracteres.");
        }

        // La contraseña se verifica exactamente como fue recibida, conservando sus espacios.
        return await _autenticacionAD.IniciarSesionAsync(
            datos.Identificador.Trim(), datos.Contrasena, cancellationToken);
    }

    public async Task<Respuesta<TSesionAutenticada>> RenovarAsync(
        TRefreshTokenSolicitud datos,
        CancellationToken cancellationToken = default)
    {
        if (!RefreshTokenValido(datos))
        {
            return CrearError<TSesionAutenticada>("Indique un refresh token con formato válido.");
        }

        return await _autenticacionAD.RenovarAsync(datos.RefreshToken, cancellationToken);
    }

    public async Task<Respuesta<bool>> CerrarSesionAsync(
        TRefreshTokenSolicitud datos,
        CancellationToken cancellationToken = default)
    {
        if (!RefreshTokenValido(datos))
        {
            return CrearError<bool>("Indique un refresh token con formato válido.");
        }

        return await _autenticacionAD.CerrarSesionAsync(datos.RefreshToken, cancellationToken);
    }

    private static bool RefreshTokenValido(TRefreshTokenSolicitud datos)
    {
        if (datos == null || string.IsNullOrEmpty(datos.RefreshToken))
        {
            return false;
        }

        if (datos.RefreshToken.Length < 43 || datos.RefreshToken.Length > 512)
        {
            return false;
        }

        foreach (char caracter in datos.RefreshToken)
        {
            if (!char.IsAsciiLetterOrDigit(caracter) && caracter != '-' && caracter != '_')
            {
                return false;
            }
        }

        return true;
    }

    private static Respuesta<T> CrearError<T>(string mensaje)
    {
        return new Respuesta<T>
        {
            Success = false,
            Error = mensaje,
            EstadoHttp = 400
        };
    }
}