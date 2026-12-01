using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfazLN;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Hotel.API.Controllers;

[ApiController]
[Route("api/[controller]")]
[AllowAnonymous]
[EnableRateLimiting("autenticacion")]
[ResponseCache(Duration = 0, Location = ResponseCacheLocation.None, NoStore = true)]
public class AutenticacionController : ControllerBase
{
    private readonly IAutenticacionLN _autenticacionLN;

    public AutenticacionController(IAutenticacionLN autenticacionLN)
    {
        _autenticacionLN = autenticacionLN;
    }

    [HttpPost("Login")]
    public async Task<IActionResult> Login(
        [FromBody] TLogin datos,
        CancellationToken cancellationToken = default)
    {
        Response.Headers.CacheControl = "no-store";
        Response.Headers.Pragma = "no-cache";

        var resultado = await _autenticacionLN.IniciarSesionAsync(
            datos: datos,
            cancellationToken: cancellationToken);

        return StatusCode(resultado.EstadoHttp, resultado);
    }

    [HttpPost("Renovar")]
    public async Task<IActionResult> Renovar(
        [FromBody] TRefreshTokenSolicitud datos,
        CancellationToken cancellationToken = default)
    {
        Response.Headers.CacheControl = "no-store";
        Response.Headers.Pragma = "no-cache";

        var resultado = await _autenticacionLN.RenovarAsync(
            datos: datos,
            cancellationToken: cancellationToken);

        return StatusCode(resultado.EstadoHttp, resultado);
    }

    [HttpPost("Logout")]
    public async Task<IActionResult> Logout(
        [FromBody] TRefreshTokenSolicitud datos,
        CancellationToken cancellationToken = default)
    {
        Response.Headers.CacheControl = "no-store";
        Response.Headers.Pragma = "no-cache";

        var resultado = await _autenticacionLN.CerrarSesionAsync(
            datos: datos,
            cancellationToken: cancellationToken);

        return StatusCode(resultado.EstadoHttp, resultado);
    }
}