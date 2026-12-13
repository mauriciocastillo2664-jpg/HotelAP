using Hotel.Utilitarios;

using Hotel.Dominio.InterfazLN;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Hotel.API.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class EstadiaController : ControllerBase
{
	private readonly IEstadiaLN _estadiaLN;

	public EstadiaController(IEstadiaLN estadiaLN)
	{
		_estadiaLN = estadiaLN;
	}

	// GET: api/Estadia/5
	[HttpGet("{reservacionId:int}")]
	public async Task<IActionResult> Listar(
		int reservacionId,
		[FromQuery] int pagina = 1,
		[FromQuery] int tamanoPagina = 20,
		CancellationToken cancellationToken = default)
	{
		if (!IntentarObtenerUsuarioId(out int usuarioId))
			return Unauthorized();

		var resultado = await _estadiaLN.ListarAsync(
			reservacionId,
			usuarioId,
			pagina,
			tamanoPagina,
			cancellationToken);

		return StatusCode(resultado.EstadoHttp, resultado);
	}

	// POST: api/Estadia/5/check-in
	[HttpPost("{reservacionId:int}/check-in")]
	public async Task<IActionResult> CheckIn(
		int reservacionId,
		[FromQuery] bool autorizarAnticipado = false,
        [FromQuery] bool identidadVerificada = false,
        [FromQuery] string? versionHuespedes = null,
		CancellationToken cancellationToken = default)
	{
		if (!IntentarObtenerUsuarioId(out int usuarioId))
			return Unauthorized();

        byte[]? version = null;
        if (versionHuespedes != null)
        {
            try { version = Convert.FromBase64String(versionHuespedes); }
            catch (FormatException) { return VersionDeHuespedesInvalida(); }
            if (version.Length != 8) return VersionDeHuespedesInvalida();
        }
		var resultado = await _estadiaLN.CheckInAsync(
			reservacionId,
			usuarioId,
			autorizarAnticipado,
            identidadVerificada,
            version,
            cancellationToken);

		return StatusCode(resultado.EstadoHttp, resultado);
	}

	// POST: api/Estadia/5/check-out
	[HttpPost("{reservacionId:int}/check-out")]
	public async Task<IActionResult> CheckOut(
		int reservacionId,
		CancellationToken cancellationToken = default)
	{
		if (!IntentarObtenerUsuarioId(out int usuarioId))
			return Unauthorized();

		var resultado = await _estadiaLN.CheckOutAsync(
			reservacionId,
			usuarioId,
			cancellationToken);

		return StatusCode(resultado.EstadoHttp, resultado);
	}

    private IActionResult VersionDeHuespedesInvalida()
    {
        return BadRequest(new Respuesta<bool>
        {
            Success = false,
            EstadoHttp = 400,
            Error = "La versión de los huéspedes no es válida. Recargue la lista."
        });
    }

	private bool IntentarObtenerUsuarioId(out int usuarioId)
	{
		return int.TryParse(
			User.FindFirst("sub")?.Value,
			out usuarioId);
	}
}
