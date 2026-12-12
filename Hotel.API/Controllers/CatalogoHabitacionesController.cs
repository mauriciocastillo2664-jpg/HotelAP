using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfazLN;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Hotel.API.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public class CatalogoHabitacionesController : ControllerBase
{
    private readonly ICatalogoHabitacionesLN _catalogo;

    public CatalogoHabitacionesController(ICatalogoHabitacionesLN catalogo)
    {
        _catalogo = catalogo;
    }

    [HttpGet("filtros")]
    public async Task<IActionResult> Filtros(CancellationToken cancellationToken)
    {
        if (!ObtenerUsuario(out int usuarioId))
        {
            return Unauthorized();
        }
        var resultado = await _catalogo.FiltrosAsync(usuarioId, cancellationToken);
        return StatusCode(resultado.EstadoHttp, resultado);
    }

    [HttpGet]
    public async Task<IActionResult> Buscar([FromQuery] TConsultaCatalogoHabitaciones datos, CancellationToken cancellationToken)
    {
        if (!ObtenerUsuario(out int usuarioId))
        {
            return Unauthorized();
        }
        var resultado = await _catalogo.BuscarAsync(datos, usuarioId, cancellationToken);
        return StatusCode(resultado.EstadoHttp, resultado);
    }

    [HttpGet("{id:int}")]
    public async Task<IActionResult> Detalle(int id, CancellationToken cancellationToken)
    {
        if (!ObtenerUsuario(out int usuarioId))
        {
            return Unauthorized();
        }
        var resultado = await _catalogo.DetalleAsync(id, usuarioId, cancellationToken);
        return StatusCode(resultado.EstadoHttp, resultado);
    }

    private bool ObtenerUsuario(out int usuarioId)
    {
        return int.TryParse(User.FindFirst("sub")?.Value, out usuarioId);
    }
}
