namespace Hotel.API.Configuracion;

public static class CorsConfiguracion
{
    public const string NombrePolitica = "WebHotel";

    public static IServiceCollection AgregarCorsWeb(
        this IServiceCollection servicios, IConfiguration configuracion)
    {
        var configurados = configuracion.GetSection("Cors:OrigenesPermitidos")
            .Get<string[]>() ?? Array.Empty<string>();
        var origenes = new List<string>();

        foreach (string origen in configurados)
        {
            bool valido = Uri.TryCreate(origen, UriKind.Absolute, out var direccion)
                && (direccion.Scheme == Uri.UriSchemeHttp || direccion.Scheme == Uri.UriSchemeHttps)
                && direccion.AbsolutePath == "/"
                && string.IsNullOrEmpty(direccion.Query)
                && string.IsNullOrEmpty(direccion.Fragment)
                && string.IsNullOrEmpty(direccion.UserInfo)
                && !direccion.Host.Contains('*');

            if (!valido)
            {
                throw new InvalidOperationException("Cors:OrigenesPermitidos debe contener orígenes HTTP o HTTPS completos.");
            }

            origenes.Add(direccion!.GetLeftPart(UriPartial.Authority));
        }

        servicios.AddCors(opciones =>
        {
            opciones.AddPolicy(NombrePolitica, politica =>
            {
                politica.WithOrigins(origenes.Distinct(StringComparer.OrdinalIgnoreCase).ToArray())
                    .WithMethods("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS")
                    .WithHeaders("Authorization", "Content-Type", "X-SignalR-User-Agent");
            });
        });

        return servicios;
    }
}
