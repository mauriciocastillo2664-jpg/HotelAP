using Hotel.Dominio.InterfazLN;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Hotel.API.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class ReservacionHabitacionController : ControllerBase
{
    private readonly IReservacionHabitacionLN _logicaNegocio;

    public ReservacionHabitacionController(IReservacionHabitacionLN logicaNegocio)
    {
        _logicaNegocio = logicaNegocio;
    }

    [HttpGet("reservacion/{reservacionId:int}")]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<IActionResult> Listar(
        int reservacionId,
        [FromQuery] int pagina = 1,
        [FromQuery] int tamanoPagina = 20,
        CancellationToken cancellationToken = default)
    {
        if (!IntentarObtenerUsuarioId(out int usuarioId))
        {
            return Unauthorized();
        }

        var resultado = await _logicaNegocio.ListarAsync(
            reservacionId: reservacionId,
            usuarioId: usuarioId,
            pagina: pagina,
            tamanoPagina: tamanoPagina,
            cancellationToken: cancellationToken);

        return StatusCode(resultado.EstadoHttp, resultado);
    }

    private bool IntentarObtenerUsuarioId(out int usuarioId)
    {
        string? identificador = User.FindFirst("sub")?.Value;
        return int.TryParse(identificador, out usuarioId) && usuarioId > 0;
    }
}
