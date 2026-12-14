using Microsoft.AspNetCore.Mvc.ApplicationModels;

namespace Hotel.API.Middleware;

public sealed class RutasVersionUno : IControllerModelConvention
{
    public void Apply(ControllerModel controller)
    {
        foreach (var selector in controller.Selectors.ToArray())
        {
            var ruta = selector.AttributeRouteModel;
            if (ruta?.Template?.StartsWith("api/", StringComparison.OrdinalIgnoreCase) != true)
            {
                continue;
            }

            // Conservamos la ruta utilizada por los APK que ya están instalados.
            var versionada = new SelectorModel(selector)
            {
                AttributeRouteModel = new AttributeRouteModel(ruta)
                {
                    Template = "api/v1/" + ruta.Template[4..]
                }
            };
            controller.Selectors.Add(versionada);
        }
    }
}
