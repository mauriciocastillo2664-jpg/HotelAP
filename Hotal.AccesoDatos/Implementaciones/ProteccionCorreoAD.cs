using Hotel.Dominio.InterfacesAD;
using Microsoft.AspNetCore.DataProtection;

namespace Hotel.AccesoDatos.Implementaciones;

public class ProteccionCorreoAD : IProteccionCorreoAD
{
    public const string Prefijo = "dp:v1:";
    private readonly IDataProtector _protector;

    public ProteccionCorreoAD(IDataProtectionProvider proveedor)
    {
        _protector = proveedor.CreateProtector("HotelAP.CorreosRecuperacion.v1");
    }

    public string Proteger(string texto)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(texto);
        return Prefijo + _protector.Protect(texto);
    }

    public string Desproteger(string texto)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(texto);
        if (!texto.StartsWith(Prefijo, StringComparison.Ordinal))
        {
            throw new ArgumentException("El mensaje de seguridad no tiene un formato protegido.");
        }

        return _protector.Unprotect(texto[Prefijo.Length..]);
    }
}
