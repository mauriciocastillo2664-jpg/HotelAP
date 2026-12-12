using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfazLN;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
namespace Hotel.API.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public class CalendarioController(ICalendarioLN logica) : ControllerBase
{
    private readonly ICalendarioLN _logica = logica;
    [HttpGet]
    public async Task<IActionResult> Consultar([FromQuery] DateOnly inicio, [FromQuery] DateOnly fin, [FromQuery] int pagina = 1, [FromQuery] int? tipoId = null, CancellationToken cancellationToken = default)
    {
        if (!Usuario(out int usuarioId))
        {
            return Unauthorized();
        }
        var resultado = await _logica.ConsultarAsync(inicio, fin, pagina, tipoId, usuarioId, cancellationToken);
        return StatusCode(resultado.EstadoHttp, resultado);
    }
    private bool Usuario(out int id)
    {
        return int.TryParse(User.FindFirst("sub")?.Value, out id) && id > 0;
    }
}
