using Hotel.API.Controllers;
using Hotel.API.Middleware;
using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfazLN;
using Hotel.LogicaNegocio.Implementaciones;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;

int aprobadas = 0;
void Verificar(bool resultado, string caso)
{
    if (!resultado)
    {
        throw new InvalidOperationException(caso);
    }
    Console.WriteLine($"OK  {caso}");
    aprobadas++;
}

var reserva = new TCrearReservacion { HabitacionId = 1, CantidadAdultos = 1 };
Verificar(reserva.DistribucionValida(), "Una habitación sin adicionales");
reserva.HabitacionesAdicionales = [2];
Verificar(!reserva.DistribucionValida(), "No deja habitaciones sin adulto");
reserva.CantidadAdultos = 4;
reserva.CantidadNinos = 2;
Verificar(reserva.DistribucionValida(), "Dos habitaciones de dos adultos y un niño");
reserva.CantidadNinos = 1;
Verificar(!reserva.DistribucionValida(), "No reparte automáticamente una ocupación desigual");
reserva.CantidadNinos = 0;
reserva.HabitacionesAdicionales = [1];
Verificar(!reserva.DistribucionValida(), "No repite la habitación principal");
reserva.HabitacionesAdicionales = [2, 2, 3];
Verificar(!reserva.DistribucionValida(), "No repite adicionales");
reserva.HabitacionesAdicionales = [-1];
Verificar(!reserva.DistribucionValida(), "Rechaza identificadores negativos");

var pedidos = new PedidoRestauranteLN(null!, null!, new SinPermisos(),
    NullLogger<PedidoRestauranteLN>.Instance, null!, null!);
var cambio = new TCambioCantidadPedido { PedidoId = 1, PlatilloId = 1, CantidadAnterior = 1, Cantidad = -1 };
Verificar((await pedidos.CambiarCantidadAsync(cambio, 1)).EstadoHttp == 400, "Cantidad negativa");
cambio.Cantidad = 1;
Verificar((await pedidos.CambiarCantidadAsync(cambio, 1)).EstadoHttp == 400, "Cambio sin efecto");
cambio.Cantidad = 2;
Verificar((await pedidos.CambiarCantidadAsync(cambio, 1)).EstadoHttp == 403, "Rechaza cambios sin permiso");
cambio.Cantidad = 0;
Verificar((await pedidos.CambiarCantidadAsync(cambio, 0)).EstadoHttp == 403, "No elimina líneas sin identidad");

var builder = WebApplication.CreateBuilder();
builder.Services.AddControllers(options => options.Conventions.Add(new RutasVersionUno()))
    .AddApplicationPart(typeof(ReservacionController).Assembly);
await using var app = builder.Build();
app.MapControllers();
var rutas = ((IEndpointRouteBuilder)app).DataSources.SelectMany(origen => origen.Endpoints)
    .OfType<RouteEndpoint>().ToArray();
var originales = rutas.Where(r => r.RoutePattern.RawText!.StartsWith("api/")
    && !r.RoutePattern.RawText.StartsWith("api/v1/")).ToArray();
Verificar(originales.Length > 0, "Rutas originales disponibles");
Verificar(originales.All(original => rutas.Any(r =>
    r.RoutePattern.RawText == "api/v1/" + original.RoutePattern.RawText![4..]
    && r.DisplayName == original.DisplayName)), "Cada acción tiene su equivalente v1");
Console.WriteLine($"{aprobadas} comprobaciones correctas.");

sealed class SinPermisos : IAutorizacionLN
{
    public Task<bool> UsuarioActivoAsync(int usuarioId, CancellationToken cancellationToken = default)
        => Task.FromResult(true);

    public Task<bool> TienePermisoAsync(int usuarioId, string permiso, CancellationToken cancellationToken = default)
        => Task.FromResult(false);
}
