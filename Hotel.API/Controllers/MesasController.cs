using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfazLN;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
namespace Hotel.API.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public class MesasController(IMesasLN logica) : ControllerBase
{
    private readonly IMesasLN _logica = logica;
    [HttpGet("activas")]
    public async Task<IActionResult> Activas(CancellationToken cancellationToken)
    {
        if (!Usuario(out int usuarioId))
        {
            return Unauthorized();
        }
        var resultado = await _logica.ActivasAsync(usuarioId, cancellationToken);
        return StatusCode(resultado.EstadoHttp, resultado);
    }
    [HttpGet("disponibles")]
    public async Task<IActionResult> Disponibles([FromQuery] DateTimeOffset inicio, [FromQuery] int minutos, [FromQuery] int personas, CancellationToken cancellationToken)
    {
        if (!Usuario(out int usuarioId))
        {
            return Unauthorized();
        }
        var resultado = await _logica.DisponiblesAsync(inicio, minutos, personas, usuarioId, cancellationToken);
        return StatusCode(resultado.EstadoHttp, resultado);
    }
    [HttpGet]
    public async Task<IActionResult> Listar([FromQuery] DateOnly fecha, [FromQuery] int pagina = 1, CancellationToken cancellationToken = default)
    {
        if (!Usuario(out int usuarioId))
        {
            return Unauthorized();
        }
        var resultado = await _logica.ListarAsync(fecha, pagina, usuarioId, cancellationToken);
        return StatusCode(resultado.EstadoHttp, resultado);
    }
    [HttpPost]
    public async Task<IActionResult> Reservar([FromBody] TReservarMesa datos, CancellationToken cancellationToken)
    {
        if (!Usuario(out int usuarioId))
        {
            return Unauthorized();
        }
        var resultado = await _logica.ReservarAsync(datos, usuarioId, cancellationToken);
        return StatusCode(resultado.EstadoHttp, resultado);
    }
    [HttpPatch]
    public async Task<IActionResult> Cambiar([FromBody] TCambiarReservaMesa datos, CancellationToken cancellationToken)
    {
        if (!Usuario(out int usuarioId))
        {
            return Unauthorized();
        }
        var resultado = await _logica.CambiarAsync(datos, usuarioId, cancellationToken);
        return StatusCode(resultado.EstadoHttp, resultado);
    }
    private bool Usuario(out int id)
    {
        return int.TryParse(User.FindFirst("sub")?.Value, out id) && id > 0;
    }
}
