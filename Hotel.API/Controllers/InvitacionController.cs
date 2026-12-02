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
public class InvitacionController : ControllerBase
{
    private readonly IInvitacionCuentaLN _invitaciones;

    public InvitacionController(IInvitacionCuentaLN invitaciones)
    {
        _invitaciones = invitaciones;
    }

    [HttpPost("Aceptar")]
    [AllowAnonymous]
    public async Task<IActionResult> Aceptar(
        [FromBody] TAceptarInvitacion datos,
        CancellationToken cancellationToken = default)
    {
        AplicarPrivacidadRespuesta();
        var resultado = await _invitaciones.AceptarAsync(datos, cancellationToken);
        return StatusCode(resultado.EstadoHttp, resultado);
    }

    [HttpPost("Reenviar/{usuarioId:int}")]
    [Authorize(Policy = "Usuarios.Gestionar")]
    public async Task<IActionResult> Reenviar(
        int usuarioId,
        CancellationToken cancellationToken = default)
    {
        AplicarPrivacidadRespuesta();
        if (!int.TryParse(User.FindFirst("sub")?.Value, out int responsableId) || responsableId <= 0)
        {
            return Unauthorized();
        }

        var resultado = await _invitaciones.ReenviarAsync(responsableId, usuarioId, cancellationToken);
        return StatusCode(resultado.EstadoHttp, resultado);
    }

    private void AplicarPrivacidadRespuesta()
    {
        Response.Headers.CacheControl = "no-store";
        Response.Headers.Pragma = "no-cache";
        Response.Headers["Referrer-Policy"] = "no-referrer";
    }
}
