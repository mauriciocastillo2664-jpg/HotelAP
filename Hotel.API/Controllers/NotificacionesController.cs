using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfazLN;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
namespace Hotel.API.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public class NotificacionesController(INotificacionesLN logica) : ControllerBase
{
    private readonly INotificacionesLN _logica = logica;
    [HttpGet]
    public async Task<IActionResult> Listar([FromQuery] int pagina = 1, CancellationToken cancellationToken = default)
    {
        if (!Usuario(out int usuarioId))
        {
            return Unauthorized();
        }
        var resultado = await _logica.ListarAsync(usuarioId, pagina, cancellationToken);
        return StatusCode(resultado.EstadoHttp, resultado);
    }
    [HttpPatch("{id:long}/leida")]
    public async Task<IActionResult> Leer(long id, CancellationToken cancellationToken)
    {
        if (!Usuario(out int usuarioId))
        {
            return Unauthorized();
        }
        var resultado = await _logica.LeerAsync(id, usuarioId, cancellationToken);
        return StatusCode(resultado.EstadoHttp, resultado);
    }
    private bool Usuario(out int id)
    {
        return int.TryParse(User.FindFirst("sub")?.Value, out id) && id > 0;
    }
}
