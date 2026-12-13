using Microsoft.Data.SqlClient;
using System.Data;

namespace Hotel.API.Servicios;

public class ReservasAusentesService : BackgroundService
{
    private readonly IConfiguration _configuracion;
    private readonly ILogger<ReservasAusentesService> _logger;

    public ReservasAusentesService(
        IConfiguration configuracion,
        ILogger<ReservasAusentesService> logger)
    {
        _configuracion = configuracion;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var reloj = new PeriodicTimer(TimeSpan.FromMinutes(1));
        do
        {
            if (_configuracion.GetValue<bool>("Reservaciones:ProcesarAusencias"))
            {
                try
                {
                    await ProcesarAsync(stoppingToken);
                }
                catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
                {
                    return;
                }
                catch (Exception error)
                {
                    _logger.LogWarning("No se pudieron procesar las ausencias: {Tipo}.", error.GetType().Name);
                }
            }
        }
        while (await reloj.WaitForNextTickAsync(stoppingToken));
    }

    private async Task ProcesarAsync(CancellationToken cancellationToken)
    {
        await using var conexion = new SqlConnection(_configuracion.GetConnectionString("DefaultConnection"));
        await conexion.OpenAsync(cancellationToken);
        await using var comando = new SqlCommand("dbo.sp_ProcesarAusencias", conexion)
        {
            CommandType = CommandType.StoredProcedure,
            CommandTimeout = 45
        };
        int cantidad = Convert.ToInt32(await comando.ExecuteScalarAsync(cancellationToken));
        if (cantidad > 0)
        {
            _logger.LogInformation("Se registraron {Cantidad} ausencias sin devolución automática.", cantidad);
        }
    }
}
