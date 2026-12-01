using Hotel.Dominio.InterfazLN;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Hotel.API.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class DetallePedidoController : ControllerBase
{
    private readonly IDetallePedidoLN _detallePedidoLN;

    public DetallePedidoController(IDetallePedidoLN logicaNegocio)
    {
        _detallePedidoLN = logicaNegocio;
    }

    [HttpGet("pedido/{pedidoId:int}")]
    public async Task<IActionResult> ListarPorPedido(
        int pedidoId,
        [FromQuery] int pagina = 1,
        [FromQuery] int tamanoPagina = 20,
        CancellationToken cancellationToken = default)
    {
        if (!IntentarObtenerUsuarioId(out int usuarioId))
        {
            return Unauthorized();
        }

        var resultado = await _detallePedidoLN.ListarPorPedidoAsync(
            pedidoId: pedidoId,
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

        var resultado = await _detallePedidoLN.ObtenerAsync(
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