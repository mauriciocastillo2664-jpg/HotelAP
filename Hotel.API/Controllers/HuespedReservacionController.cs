using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfazLN;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Hotel.API.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class HuespedReservacionController : ControllerBase
{
    private readonly IHuespedReservacionLN _logicaNegocio;

    public HuespedReservacionController(IHuespedReservacionLN logicaNegocio)
    {
        _logicaNegocio = logicaNegocio;
    }

    [HttpGet("reservacion/{reservacionId:int}")]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<IActionResult> Listar(
        int reservacionId,
        [FromQuery] int pagina = 1,
        [FromQuery] int tamanoPagina = 20,
        CancellationToken cancellationToken = default)
    {
        if (!IntentarObtenerUsuarioId(out int usuarioId))
        {
            return Unauthorized();
        }

        var resultado = await _logicaNegocio.ListarAsync(
            reservacionId: reservacionId,
            usuarioId: usuarioId,
            pagina: pagina,
            tamanoPagina: tamanoPagina,
            cancellationToken: cancellationToken);

        return StatusCode(resultado.EstadoHttp, resultado);
    }

    [HttpGet("reservacion/{reservacionId:int}/registro")]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<IActionResult> ObtenerRegistro(int reservacionId, CancellationToken cancellationToken)
    {
        if (!IntentarObtenerUsuarioId(out int usuarioId)) return Unauthorized();
        var resultado = await _logicaNegocio.ObtenerRegistroAsync(reservacionId, usuarioId, cancellationToken);
        return StatusCode(resultado.EstadoHttp, resultado);
    }

    [HttpPut("reservacion/{reservacionId:int}/acompanantes")]
    public async Task<IActionResult> GuardarAcompanantes(int reservacionId, [FromBody] TGuardarAcompanantes datos, CancellationToken cancellationToken)
    {
        if (!IntentarObtenerUsuarioId(out int usuarioId)) return Unauthorized();
        var resultado = await _logicaNegocio.GuardarAsync(reservacionId, datos, usuarioId, cancellationToken);
        return StatusCode(resultado.EstadoHttp, resultado);
    }

    private bool IntentarObtenerUsuarioId(out int usuarioId)
    {
        string? identificador = User.FindFirst("sub")?.Value;
        return int.TryParse(identificador, out usuarioId) && usuarioId > 0;
    }
}
