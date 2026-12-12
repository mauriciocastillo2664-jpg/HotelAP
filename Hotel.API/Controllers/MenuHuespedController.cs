using Hotel.Dominio.InterfazLN;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Hotel.API.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class MenuHuespedController : ControllerBase
{
    private readonly IMenuHuespedLN _menuHuespedLN;

    public MenuHuespedController(IMenuHuespedLN menuHuespedLN)
    {
        _menuHuespedLN = menuHuespedLN;
    }

    [HttpGet]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<IActionResult> Listar(
        int pagina = 1,
        int tamanoPagina = 20,
        CancellationToken cancellationToken = default)
    {
        if (!int.TryParse(User.FindFirst("sub")?.Value, out int usuarioId))
        {
            return Unauthorized();
        }

        var resultado = await _menuHuespedLN.ListarAsync(
            usuarioId, pagina, tamanoPagina, cancellationToken);

        return StatusCode(resultado.EstadoHttp, resultado);
    }
}
