using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfazLN;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Hotel.API.Controllers;

[ApiController]
[Route("api/[controller]")]
[AllowAnonymous]
[EnableRateLimiting("autenticacion")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public class RegistroClienteController : ControllerBase
{
    private readonly IRegistroClienteLN _registro;

    public RegistroClienteController(IRegistroClienteLN registro)
    {
        _registro = registro;
    }

    [HttpGet("TiposIdentificacion")]
    public async Task<IActionResult> TiposIdentificacion(CancellationToken cancellationToken)
    {
        var resultado = await _registro.TiposIdentificacionAsync(cancellationToken);
        return StatusCode(resultado.EstadoHttp, resultado);
    }

    [HttpPost]
    public async Task<IActionResult> Registrar([FromBody] TRegistroCliente datos, CancellationToken cancellationToken)
    {
        var resultado = await _registro.RegistrarAsync(datos, cancellationToken);
        return StatusCode(resultado.EstadoHttp, resultado);
    }

    [HttpPost("Reenviar")]
    public async Task<IActionResult> Reenviar([FromBody] TReenviarRegistroCliente datos, CancellationToken cancellationToken)
    {
        var resultado = await _registro.ReenviarAsync(datos.Email, cancellationToken);
        return StatusCode(resultado.EstadoHttp, resultado);
    }
}
