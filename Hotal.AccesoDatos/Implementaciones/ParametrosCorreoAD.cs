using Hotel.AccesoDatos.Contexto;
using Microsoft.EntityFrameworkCore;

namespace Hotel.AccesoDatos.Implementaciones;

// los valores se editan en Configuración; appsettings queda solo de respaldo
public static class ParametrosCorreoAD
{
    public const string NombreRespaldo = "Hotel Palmera Dorada";

    public static async Task<string> NombreHotelAsync(HotelContext contexto, CancellationToken cancellationToken)
    {
        string? nombre = await contexto.Parametros.AsNoTracking()
            .Where(parametro => parametro.Clave == "NombreHotel")
            .Select(parametro => parametro.Valor)
            .SingleOrDefaultAsync(cancellationToken);
        return string.IsNullOrWhiteSpace(nombre) ? NombreRespaldo : nombre.Trim();
    }

    public static async Task<int> MinutosRecuperacionAsync(HotelContext contexto, int respaldo, CancellationToken cancellationToken)
    {
        int? minutos = await LeerEnteroAsync(contexto, "MinutosTokenRecuperacion", cancellationToken);
        return Math.Clamp(minutos ?? respaldo, 1, 60);
    }

    public static async Task<int> MinutosInvitacionAsync(HotelContext contexto, int respaldo, CancellationToken cancellationToken)
    {
        int? horas = await LeerEnteroAsync(contexto, "HorasTokenVerificacion", cancellationToken);
        return Math.Clamp(horas.HasValue ? horas.Value * 60 : respaldo, 1, 1440);
    }

    private static async Task<int?> LeerEnteroAsync(HotelContext contexto, string clave, CancellationToken cancellationToken)
    {
        string? valor = await contexto.Parametros.AsNoTracking()
            .Where(parametro => parametro.Clave == clave)
            .Select(parametro => parametro.Valor)
            .SingleOrDefaultAsync(cancellationToken);
        return int.TryParse(valor, out int numero) && numero > 0 ? numero : null;
    }
}
