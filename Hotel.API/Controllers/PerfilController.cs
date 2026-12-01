using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfazLN;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Hotel.API.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class PerfilController : ControllerBase
{
    private readonly IPerfilLN _perfilLN;

    public PerfilController(IPerfilLN perfilLN)
    {
        _perfilLN = perfilLN;
    }

    [HttpGet]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<IActionResult> Obtener(CancellationToken cancellationToken = default)
    {
        if (!IntentarObtenerUsuarioId(out int usuarioId))
        {
            return Unauthorized();
        }

        var resultado = await _perfilLN.ObtenerAsync(usuarioId, cancellationToken);
        return StatusCode(resultado.EstadoHttp, resultado);
    }

    [HttpPut]
    public async Task<IActionResult> Actualizar(
        [FromBody] TActualizarPerfil datos,
        CancellationToken cancellationToken = default)
    {
        if (!IntentarObtenerUsuarioId(out int usuarioId))
        {
            return Unauthorized();
        }

        Response.Headers.CacheControl = "no-store";
        var resultado = await _perfilLN.ActualizarAsync(usuarioId, datos, cancellationToken);
        return StatusCode(resultado.EstadoHttp, resultado);
    }

    private bool IntentarObtenerUsuarioId(out int usuarioId)
    {
        string? identificador = User.FindFirst("sub")?.Value;
        return int.TryParse(identificador, out usuarioId) && usuarioId > 0;
    }
}
