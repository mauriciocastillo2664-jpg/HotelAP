using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfacesAD;
using Microsoft.Extensions.Configuration;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;
using System.Globalization;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;

namespace Hotel.AccesoDatos.Implementaciones;

public class TokenAD : ITokenAD
{
    private readonly string _emisor;
    private readonly string _audiencia;
    private readonly string _clave;
    private readonly int _minutosAccessToken;

    public TokenAD(IConfiguration configuracion)
    {
        _emisor = configuracion["Jwt:Issuer"] ?? string.Empty;
        _audiencia = configuracion["Jwt:Audience"] ?? string.Empty;
        _clave = configuracion["Jwt:Key"] ?? string.Empty;
        _minutosAccessToken = LeerDuracion(configuracion["Jwt:MinutosAccessToken"], 15, 30);
        DiasRefreshToken = LeerDuracion(configuracion["Jwt:DiasRefreshToken"], 7, 30);

        EstaConfigurado = !string.IsNullOrWhiteSpace(_emisor)
            && !string.IsNullOrWhiteSpace(_audiencia)
            && !string.IsNullOrWhiteSpace(_clave)
            && Encoding.UTF8.GetByteCount(_clave) >= 32
            && _minutosAccessToken > 0
            && DiasRefreshToken > 0;
    }

    public bool EstaConfigurado { get; }

    public int DiasRefreshToken { get; }

    public TAccessToken Emitir(TIdentidadAutenticada identidad, DateTime ahoraUtc)
    {
        ArgumentNullException.ThrowIfNull(identidad);

        if (!EstaConfigurado)
        {
            throw new InvalidOperationException("Falta una configuración JWT válida en el servidor.");
        }

        if (identidad.Id <= 0 || ahoraUtc.Kind != DateTimeKind.Utc)
        {
            throw new ArgumentException("Se requiere una identidad válida y una fecha UTC.");
        }

        var claims = new List<Claim>
        {
            new("sub", identidad.Id.ToString(CultureInfo.InvariantCulture)),
            new("userId", identidad.Id.ToString(CultureInfo.InvariantCulture)),
            new("email", identidad.Email),
            new("given_name", identidad.Nombres),
            new("family_name", identidad.Apellidos),
            new("fullName", $"{identidad.Nombres} {identidad.Apellidos}".Trim()),
            new("jti", Guid.NewGuid().ToString("N"))
        };

        if (identidad.ClienteId.HasValue)
        {
            claims.Add(new Claim("clienteId", identidad.ClienteId.Value.ToString(CultureInfo.InvariantCulture)));
        }

        foreach (string rol in identidad.Roles.Distinct(StringComparer.Ordinal))
        {
            claims.Add(new Claim("role", rol));
        }

        foreach (string permiso in identidad.Permisos.Distinct(StringComparer.Ordinal))
        {
            claims.Add(new Claim("permission", permiso));
        }

        DateTime expiracion = ahoraUtc.AddMinutes(_minutosAccessToken);
        var descripcion = new SecurityTokenDescriptor
        {
            Subject = new ClaimsIdentity(claims),
            Issuer = _emisor,
            Audience = _audiencia,
            IssuedAt = ahoraUtc,
            NotBefore = ahoraUtc,
            Expires = expiracion,
            SigningCredentials = new SigningCredentials(
                new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_clave)),
                SecurityAlgorithms.HmacSha256)
        };

        var manejador = new JsonWebTokenHandler();
        return new TAccessToken
        {
            Token = manejador.CreateToken(descripcion),
            ExpiraUtc = expiracion
        };
    }

    public string CrearRefreshToken()
    {
        return Base64UrlEncoder.Encode(RandomNumberGenerator.GetBytes(64));
    }

    public string ObtenerHashRefreshToken(string token)
    {
        ArgumentException.ThrowIfNullOrEmpty(token);

        byte[] hash = SHA256.HashData(Encoding.UTF8.GetBytes(token));
        return Convert.ToHexString(hash);
    }

    private static int LeerDuracion(string? valor, int predeterminado, int maximo)
    {
        if (valor == null)
        {
            return predeterminado;
        }

        bool valido = int.TryParse(valor, NumberStyles.None, CultureInfo.InvariantCulture, out int duracion);
        if (!valido || duracion < 1 || duracion > maximo)
        {
            return 0;
        }

        return duracion;
    }
}
