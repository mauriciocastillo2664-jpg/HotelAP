using Hotel.AccesoDatos.Contexto;
using Hotel.AccesoDatos.Implementaciones;
using Hotel.Dominio.InterfacesAD;
using Microsoft.EntityFrameworkCore;

namespace Hotel.API.Servicios;

public class EnvioCorreosService : BackgroundService
{
    private readonly IServiceScopeFactory _scopes;
    private readonly IEnvioCorreoAD _envio;
    private readonly ILogger<EnvioCorreosService> _logger;
    private readonly int _minutosRecuperacion;
    private readonly int _minutosInvitacion;
    private readonly int _intervaloSegundos;

    public EnvioCorreosService(
        IServiceScopeFactory scopes,
        IEnvioCorreoAD envio,
        ILogger<EnvioCorreosService> logger, IConfiguration configuracion)
    {
        _scopes = scopes;
        _envio = envio;
        _logger = logger;
        _minutosRecuperacion = Math.Clamp(configuracion.GetValue<int?>("Recuperacion:MinutosVigencia") ?? 15, 1, 60);
        _minutosInvitacion = Math.Clamp(configuracion.GetValue<int?>("Invitaciones:MinutosVigencia") ?? 60, 1, 1440);
        _intervaloSegundos = Math.Clamp(configuracion.GetValue<int?>("Correo:IntervaloSegundos") ?? 15, 1, 300);
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!_envio.EstaConfigurado)
        {
            _logger.LogInformation("El envío de correos permanece deshabilitado hasta configurar SMTP.");
            return;
        }

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await ProcesarSiguienteAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception)
            {
                _logger.LogWarning("No se pudo procesar la cola de correos en este intento.");
            }

            try
            {
                await Task.Delay(TimeSpan.FromSeconds(_intervaloSegundos), stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
        }
    }

    public async Task<bool> ProcesarSiguienteAsync(CancellationToken cancellationToken = default)
    {
        if (!_envio.EstaConfigurado)
        {
            return false;
        }

        await using var scope = _scopes.CreateAsyncScope();
        var contexto = scope.ServiceProvider.GetRequiredService<HotelContext>();
        var proteccion = scope.ServiceProvider.GetRequiredService<IProteccionCorreoAD>();
        var estados = await contexto.EstadosCorreo.AsNoTracking()
            .Where(estado => estado.Nombre == "Pendiente" || estado.Nombre == "Enviado" || estado.Nombre == "Fallido")
            .ToDictionaryAsync(estado => estado.Nombre, estado => estado.Id, cancellationToken);
        if (estados.Count != 3)
        {
            throw new InvalidOperationException("Faltan los estados de la cola de correos.");
        }

        int pendiente = estados["Pendiente"];
        await using var transaccion = await contexto.Database.BeginTransactionAsync(cancellationToken);
        var correo = await contexto.Correos
            .FromSqlInterpolated($"SELECT TOP (1) * FROM dbo.Correos WITH (UPDLOCK, READPAST, ROWLOCK) WHERE Direccion=N'Enviado' AND EstadoCorreoId={pendiente} AND Intentos<3 ORDER BY Id")
            .SingleOrDefaultAsync(cancellationToken);
        if (correo == null)
        {
            return false;
        }

        bool protegido = correo.Cuerpo.StartsWith(ProteccionCorreoAD.Prefijo, StringComparison.Ordinal);
        string? tipoCorreo = await contexto.TiposCorreo.AsNoTracking()
            .Where(tipo => tipo.Id == correo.TipoCorreoId)
            .Select(tipo => tipo.Nombre)
            .SingleOrDefaultAsync(cancellationToken);
        bool contenidoSeguridad = tipoCorreo == "RecuperarContrasena" || tipoCorreo == "VerificacionCuenta";
        int minutosVigencia = tipoCorreo == "VerificacionCuenta"
            ? await ParametrosCorreoAD.MinutosInvitacionAsync(contexto, _minutosInvitacion, cancellationToken)
            : await ParametrosCorreoAD.MinutosRecuperacionAsync(contexto, _minutosRecuperacion, cancellationToken);

        try
        {
            if (contenidoSeguridad && (!protegido
                || correo.FechaRegistro.AddMinutes(minutosVigencia) <= DateTime.UtcNow))
            {
                correo.Intentos++;
                correo.EstadoCorreoId = estados["Fallido"];
                correo.MensajeError = "El contenido de seguridad ya no está disponible para envío.";
                correo.Cuerpo = "Contenido de seguridad descartado.";
                await contexto.SaveChangesAsync(cancellationToken);
                await transaccion.CommitAsync(cancellationToken);
                return true;
            }

            string cuerpo = protegido ? proteccion.Desproteger(correo.Cuerpo) : correo.Cuerpo;
            await _envio.EnviarAsync(correo.Destinatario, correo.Asunto, cuerpo, cancellationToken);
            correo.Intentos++;
            correo.EstadoCorreoId = estados["Enviado"];
            correo.FechaEnvio = DateTime.UtcNow;
            correo.MensajeError = null;
            if (protegido)
            {
                correo.Cuerpo = "Contenido de seguridad entregado.";
            }
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception)
        {
            correo.Intentos++;
            correo.MensajeError = "No fue posible entregar el correo en este intento.";
            if (correo.Intentos >= 3)
            {
                correo.EstadoCorreoId = estados["Fallido"];
                if (protegido)
                {
                    correo.Cuerpo = "Contenido de seguridad descartado tras agotar los intentos.";
                }
            }

            _logger.LogWarning("El correo {CorreoId} no pudo entregarse en el intento {Intento}.", correo.Id, correo.Intentos);
        }

        await contexto.SaveChangesAsync(cancellationToken);
        await transaccion.CommitAsync(cancellationToken);
        return true;
    }
}
