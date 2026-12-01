using Hotel.Dominio.InterfazLN;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Hotel.API.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class HistorialEstadoPedidoController : ControllerBase
{
    private readonly IHistorialEstadoPedidoLN _historialEstadoPedidoLN;

    public HistorialEstadoPedidoController(IHistorialEstadoPedidoLN logicaNegocio)
    {
        _historialEstadoPedidoLN = logicaNegocio;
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

        var resultado = await _historialEstadoPedidoLN.ListarPorPedidoAsync(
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

        var resultado = await _historialEstadoPedidoLN.ObtenerAsync(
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