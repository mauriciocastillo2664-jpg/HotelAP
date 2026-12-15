using Hotel.API.Controllers;
using Hotel.API.Configuracion;
using Hotel.API.Middleware;
using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfazLN;
using Hotel.LogicaNegocio.Implementaciones;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using System.Security.Claims;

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
var estadoCuenta = new SinPermisos();
using var serviciosCuenta = new ServiceCollection()
    .AddSingleton<IAutorizacionLN>(estadoCuenta).BuildServiceProvider();
var http = new DefaultHttpContext { RequestServices = serviciosCuenta };
var esquema = new AuthenticationScheme("Bearer", null, typeof(JwtBearerHandler));
var opciones = new JwtBearerOptions();
var identidad = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim("sub", "7") }, "Bearer"));

var antesDelBloqueo = new TokenValidatedContext(http, esquema, opciones) { Principal = identidad };
await ValidacionCuentaJwt.ValidarAsync(antesDelBloqueo);
Verificar(antesDelBloqueo.Result?.Failure == null, "Admite una cuenta activa");

estadoCuenta.Activo = false;
var despuesDelBloqueo = new TokenValidatedContext(http, esquema, opciones) { Principal = identidad };
await ValidacionCuentaJwt.ValidarAsync(despuesDelBloqueo);
Verificar(despuesDelBloqueo.Result?.Failure != null, "Rechaza el mismo token después de bloquear la cuenta");

var sinIdentificador = new TokenValidatedContext(http, esquema, opciones);
await ValidacionCuentaJwt.ValidarAsync(sinIdentificador);
Verificar(sinIdentificador.Result?.Failure != null, "Rechaza un token sin identificador");

Console.WriteLine($"{aprobadas} comprobaciones correctas.");

sealed class SinPermisos : IAutorizacionLN
{
    public bool Activo { get; set; } = true;

    public Task<bool> UsuarioActivoAsync(int usuarioId, CancellationToken cancellationToken = default)
        => Task.FromResult(Activo);

    public Task<bool> TienePermisoAsync(int usuarioId, string permiso, CancellationToken cancellationToken = default)
        => Task.FromResult(false);
}
