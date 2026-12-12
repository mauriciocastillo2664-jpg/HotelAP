using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfazLN;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Hotel.API.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class PedidoHuespedController : ControllerBase
{
    private readonly IPedidoHuespedLN _pedidos;

    public PedidoHuespedController(IPedidoHuespedLN pedidos)
    {
        _pedidos = pedidos;
    }

    [HttpPost]
    public async Task<IActionResult> Crear([FromBody] TPedidoCarrito datos, CancellationToken cancellationToken)
    {
        if (!int.TryParse(User.FindFirst("sub")?.Value, out int usuarioId))
        {
            return Unauthorized();
        }
        var resultado = await _pedidos.CrearAsync(datos, usuarioId, cancellationToken);
        return StatusCode(resultado.EstadoHttp, resultado);
    }
}
