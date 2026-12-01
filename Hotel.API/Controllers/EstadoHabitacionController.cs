using Hotel.Dominio.InterfazLN;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Hotel.API.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class EstadoHabitacionController : ControllerBase
{
    private readonly IEstadoHabitacionLN _logicaNegocio;

    public EstadoHabitacionController(IEstadoHabitacionLN logicaNegocio)
    {
        _logicaNegocio = logicaNegocio;
    }

    [HttpGet("Listar")]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<IActionResult> Listar(
        [FromQuery] int pagina = 1,
        [FromQuery] int tamanoPagina = 20,
        CancellationToken cancellationToken = default)
    {
        var resultado = await _logicaNegocio.ListarAsync(
            pagina: pagina,
            tamanoPagina: tamanoPagina,
            cancellationToken: cancellationToken);

        return StatusCode(resultado.EstadoHttp, resultado);
    }

    [HttpGet("Buscar")]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<IActionResult> Buscar(
        [FromQuery] string texto = "",
        [FromQuery] int pagina = 1,
        [FromQuery] int tamanoPagina = 20,
        CancellationToken cancellationToken = default)
    {
        var resultado = await _logicaNegocio.BuscarAsync(
            texto: texto,
            pagina: pagina,
            tamanoPagina: tamanoPagina,
            cancellationToken: cancellationToken);

        return StatusCode(resultado.EstadoHttp, resultado);
    }

    [HttpGet("Obtener/{id:int}")]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<IActionResult> Obtener(
        int id,
        CancellationToken cancellationToken = default)
    {
        var resultado = await _logicaNegocio.ObtenerAsync(
            id: id,
            cancellationToken: cancellationToken);

        return StatusCode(resultado.EstadoHttp, resultado);
    }
}