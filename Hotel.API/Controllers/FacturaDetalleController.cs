using Hotel.Dominio.InterfazLN;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Hotel.API.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class FacturaDetalleController : ControllerBase
{
    private readonly IFacturaDetalleLN _facturaDetalleLN;

    public FacturaDetalleController(IFacturaDetalleLN logicaNegocio)
    {
        _facturaDetalleLN = logicaNegocio;
    }

    [HttpGet("factura/{facturaId:int}")]
    public async Task<IActionResult> ListarPorFactura(
        int facturaId,
        [FromQuery] int pagina = 1,
        [FromQuery] int tamanoPagina = 20,
        CancellationToken cancellationToken = default)
    {
        if (!IntentarObtenerUsuarioId(out int usuarioId))
        {
            return Unauthorized();
        }

        var resultado = await _facturaDetalleLN.ListarPorFacturaAsync(
            facturaId: facturaId,
            usuarioId: usuarioId,
            pagina: pagina,
            tamanoPagina: tamanoPagina,
            cancellationToken: cancellationToken);

        return StatusCode(resultado.EstadoHttp, resultado);
    }

    [HttpGet("{id:int}")]
    public async Task<IActionResult> Obtener(
        int id,
        CancellationToken cancellationToken = default)
    {
        if (!IntentarObtenerUsuarioId(out int usuarioId))
        {
            return Unauthorized();
        }

        var resultado = await _facturaDetalleLN.ObtenerAsync(
            id: id,
            usuarioId: usuarioId,
            cancellationToken: cancellationToken);

        return StatusCode(resultado.EstadoHttp, resultado);
    }

    private bool IntentarObtenerUsuarioId(out int usuarioId)
    {
        string? identificador = User.FindFirst("sub")?.Value;
        return int.TryParse(identificador, out usuarioId) && usuarioId > 0;
    }
}