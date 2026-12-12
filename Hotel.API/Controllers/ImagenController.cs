using Hotel.API.Servicios;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Hotel.API.Controllers;

[ApiController]
[Route("api/[controller]")]
public class ImagenController : ControllerBase
{
	private readonly AlmacenImagenes _almacen;

	public ImagenController(AlmacenImagenes almacen)
	{
		_almacen = almacen;
	}

	// POST: api/Imagen/Platillo (multipart, campo "archivo")
	[HttpPost("Platillo")]
	[Authorize(Policy = "Menu.Editar")]
	[RequestSizeLimit(AlmacenImagenes.TamanoMaximo + 64 * 1024)]
	public async Task<IActionResult> Platillo(
		IFormFile? archivo,
		CancellationToken cancellationToken = default)
	{
		var resultado = await _almacen.GuardarAsync(archivo, "platillos", cancellationToken);
		if (resultado.Success)
		{
			// la web corre en otro puerto, por eso se devuelve la dirección completa
			resultado.Data = $"{Request.Scheme}://{Request.Host}{Request.PathBase}{resultado.Data}";
		}

		return StatusCode(resultado.EstadoHttp, resultado);
	}
}
