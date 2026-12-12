using Hotel.API.Servicios;
using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfazLN;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
namespace Hotel.API.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public class ReportesPeriodoController : ControllerBase
{
    private readonly IReportesPeriodoLN _reportes;
    private readonly ExportadorReporteExcel _excel;
    public ReportesPeriodoController(IReportesPeriodoLN reportes, ExportadorReporteExcel excel)
    {
        _reportes = reportes;
        _excel = excel;
    }
    [HttpGet]
    public async Task<IActionResult> Consultar([FromQuery] TConsultaReportePeriodo datos, CancellationToken cancellationToken)
    {
        if (!Usuario(out int usuarioId))
        {
            return Unauthorized();
        }
        var resultado = await _reportes.ConsultarAsync(datos, usuarioId, cancellationToken);
        return StatusCode(resultado.EstadoHttp, resultado);
    }
    [HttpGet("excel")]
    public async Task<IActionResult> Excel([FromQuery] TConsultaReportePeriodo datos, CancellationToken cancellationToken)
    {
        if (!Usuario(out int usuarioId))
        {
            return Unauthorized();
        }
        var resultado = await _reportes.ExportarAsync(datos, usuarioId, cancellationToken);
        if (!resultado.Success || resultado.Data == null)
        {
            return StatusCode(resultado.EstadoHttp, resultado);
        }
        byte[] archivo = _excel.Generar(resultado.Data, cancellationToken);
        return File(archivo, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            $"{datos.Tipo}-{datos.Desde:yyyyMMdd}-{datos.Hasta:yyyyMMdd}.xlsx");
    }
    [HttpGet("filtros")]
    public async Task<IActionResult> Filtros([FromQuery] string? busqueda, CancellationToken cancellationToken)
    {
        if (!Usuario(out int usuarioId))
        {
            return Unauthorized();
        }
        var resultado = await _reportes.FiltrosAsync(busqueda ?? string.Empty, usuarioId, cancellationToken);
        return StatusCode(resultado.EstadoHttp, resultado);
    }

    [HttpGet("dashboard")]
    public async Task<IActionResult> Dashboard(CancellationToken cancellationToken)
    {
        if (!Usuario(out int usuarioId))
        {
            return Unauthorized();
        }
        var resultado = await _reportes.DashboardAsync(usuarioId, cancellationToken);
        return StatusCode(resultado.EstadoHttp, resultado);
    }
    private bool Usuario(out int id)
    {
        return int.TryParse(User.FindFirst("sub")?.Value, out id) && id > 0;
    }
}
