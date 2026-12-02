using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfazLN;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Hotel.API.Controllers;

[ApiController]
[Route("api/[controller]")]
[EnableRateLimiting("autenticacion")]
[ResponseCache(Duration = 0, Location = ResponseCacheLocation.None, NoStore = true)]
public class ContrasenaController : ControllerBase
{
    private readonly IContrasenaCuentaLN _contrasenas;

    public ContrasenaController(IContrasenaCuentaLN contrasenas)
    {
        _contrasenas = contrasenas;
    }

    [HttpPost("Cambiar")]
    [Authorize]
    public async Task<IActionResult> Cambiar(
        [FromBody] TCambiarContrasena datos,
        CancellationToken cancellationToken = default)
    {
        AplicarPrivacidadRespuesta();
        if (!IntentarObtenerUsuarioId(out int usuarioId))
        {
            return Unauthorized();
        }

        var resultado = await _contrasenas.CambiarAsync(
            usuarioId: usuarioId,
            datos: datos,
            cancellationToken: cancellationToken);

        return StatusCode(resultado.EstadoHttp, resultado);
    }

    [HttpPost("SolicitarRecuperacion")]
    [AllowAnonymous]
    public async Task<IActionResult> SolicitarRecuperacion(
        [FromBody] TSolicitarRecuperacion datos,
        CancellationToken cancellationToken = default)
    {
        AplicarPrivacidadRespuesta();
        var resultado = await _contrasenas.SolicitarRecuperacionAsync(
            datos: datos,
            cancellationToken: cancellationToken);

        return StatusCode(resultado.EstadoHttp, resultado);
    }

    [HttpPost("Restablecer")]
    [AllowAnonymous]
    public async Task<IActionResult> Restablecer(
        [FromBody] TRestablecerContrasena datos,
        CancellationToken cancellationToken = default)
    {
        AplicarPrivacidadRespuesta();
        var resultado = await _contrasenas.RestablecerAsync(
            datos: datos,
            cancellationToken: cancellationToken);

        return StatusCode(resultado.EstadoHttp, resultado);
    }

    private bool IntentarObtenerUsuarioId(out int usuarioId)
    {
        string? identificador = User.FindFirst("sub")?.Value;
        return int.TryParse(identificador, out usuarioId) && usuarioId > 0;
    }

    private void AplicarPrivacidadRespuesta()
    {
        Response.Headers.CacheControl = "no-store";
        Response.Headers.Pragma = "no-cache";
    }
}
