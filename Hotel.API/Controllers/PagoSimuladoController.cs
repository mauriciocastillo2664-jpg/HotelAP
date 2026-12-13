using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfazLN;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Hotel.API.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public class PagoSimuladoController : ControllerBase
{
    private readonly IPagoSimuladoLN _pagos;

    public PagoSimuladoController(IPagoSimuladoLN pagos)
    {
        _pagos = pagos;
    }

    [HttpGet("configuracion")]
    public IActionResult Configuracion()
    {
        return Ok(new { habilitado = _pagos.Habilitado });
    }

    [HttpPost("anticipo")]
    public async Task<IActionResult> PagarAnticipo(
        [FromBody] TPagoSimulado datos,
        CancellationToken cancellationToken)
    {
        if (!int.TryParse(User.FindFirst("sub")?.Value, out int usuarioId))
        {
            return Unauthorized();
        }
        var resultado = await _pagos.PagarAnticipoAsync(datos, usuarioId, cancellationToken);
        return StatusCode(resultado.EstadoHttp, resultado);
    }
    [HttpPost("saldo")]
    public async Task<IActionResult> PagarSaldo([FromBody] TPagoSimulado datos, CancellationToken cancellationToken)
    {
        if (!int.TryParse(User.FindFirst("sub")?.Value, out int usuarioId))
        {
            return Unauthorized();
        }
        var resultado = await _pagos.PagarSaldoAsync(datos, usuarioId, cancellationToken);
        return StatusCode(resultado.EstadoHttp, resultado);
    }

    [HttpPost("pedido")]
    public async Task<IActionResult> PagarPedido([FromBody] TPagoPedidoSimulado datos, CancellationToken cancellationToken)
    {
        if (!int.TryParse(User.FindFirst("sub")?.Value, out int usuarioId))
        {
            return Unauthorized();
        }
        var resultado = await _pagos.PagarPedidoAsync(datos, usuarioId, cancellationToken);
        return StatusCode(resultado.EstadoHttp, resultado);
    }
}
