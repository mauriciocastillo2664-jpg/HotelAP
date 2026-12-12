using Microsoft.AspNetCore.SignalR;
using Microsoft.Data.SqlClient;
namespace Hotel.API.Servicios;

public class EmisionNotificacionesService(
    IConfiguration configuracion,
    IHubContext<NotificacionesHub> hub,
    ILogger<EmisionNotificacionesService> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await EmitirAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception error)
            {
                logger.LogWarning("No se pudieron emitir las notificaciones: {Tipo}.", error.GetType().Name);
            }
            await Task.Delay(TimeSpan.FromSeconds(5), stoppingToken);
        }
    }
    private async Task EmitirAsync(CancellationToken cancellationToken)
    {
        await using var conexion = new SqlConnection(configuracion.GetConnectionString("DefaultConnection"));
        await conexion.OpenAsync(cancellationToken);
        await using var existe = new SqlCommand("SELECT OBJECT_ID(N'dbo.Notificaciones',N'U')", conexion);
        if (await existe.ExecuteScalarAsync(cancellationToken) is DBNull)
        {
            return;
        }
        await using var transaccion = (SqlTransaction)await conexion.BeginTransactionAsync(cancellationToken);
        await using var consulta = new SqlCommand("""
            SELECT TOP(100) Id,UsuarioId FROM dbo.Notificaciones WITH(UPDLOCK,READPAST,ROWLOCK)
            WHERE Emitida=0 ORDER BY Id;
            """, conexion, transaccion);
        var pendientes = new List<(long Id, int Usuario)>();
        await using (var lector = await consulta.ExecuteReaderAsync(cancellationToken))
        {
            while (await lector.ReadAsync(cancellationToken))
            {
                pendientes.Add((lector.GetInt64(0), lector.GetInt32(1)));
            }
        }
        foreach (var pendiente in pendientes)
        {
            // El canal solo anuncia un Id; el contenido se consulta por API con permisos actuales.
            await hub.Clients.Group(NotificacionesHub.Grupo(pendiente.Usuario))
                .SendAsync("Cambio", pendiente.Id, cancellationToken);
            await using var marcar = new SqlCommand("UPDATE dbo.Notificaciones SET Emitida=1 WHERE Id=@id", conexion, transaccion);
            marcar.Parameters.AddWithValue("@id", pendiente.Id);
            await marcar.ExecuteNonQueryAsync(cancellationToken);
        }
        await transaccion.CommitAsync(cancellationToken);
    }
}
