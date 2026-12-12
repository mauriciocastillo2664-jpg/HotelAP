using System.Text.RegularExpressions;

namespace Hotel.Utilitarios;

public static class DireccionImagen
{
    // rutas propias de la web como /assets/menu/cafe.jpg; sin // ni .. para no salirse del sitio
    private static readonly Regex RutaLocal = new(@"^/(?!/)(?!.*\.\.)[A-Za-z0-9/_\-.]+$", RegexOptions.Compiled);

    public static bool EsValida(string? direccion)
    {
        if (string.IsNullOrWhiteSpace(direccion))
        {
            return false;
        }

        string texto = direccion.Trim();
        if (RutaLocal.IsMatch(texto))
        {
            return true;
        }

        return Uri.TryCreate(texto, UriKind.Absolute, out var uri)
            && (uri.Scheme == Uri.UriSchemeHttps || uri.Scheme == Uri.UriSchemeHttp);
    }
}
