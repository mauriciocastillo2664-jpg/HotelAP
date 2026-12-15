using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfacesAD;
using Hotel.Dominio.InterfazLN;
using Hotel.Utilitarios;
namespace Hotel.LogicaNegocio.Implementaciones;

public class MesasLN : IMesasLN
{
    private readonly IMesasAD _datos;
    private readonly IAutorizacionLN _autorizacion;
    public MesasLN(IMesasAD datos, IAutorizacionLN autorizacion)
    {
        _datos = datos;
        _autorizacion = autorizacion;
    }
    private async Task<bool> PuedeConsultar(int usuarioId, CancellationToken cancellationToken)
    {
        return await _autorizacion.TienePermisoAsync(usuarioId,"Pedidos.Propios",cancellationToken)
            || await _autorizacion.TienePermisoAsync(usuarioId,"Pedidos.Gestionar",cancellationToken);
    }
    private static bool HorarioValido(DateTimeOffset inicio, int minutos, int personas)
    {
        var local = inicio.ToOffset(TimeSpan.FromHours(-6));
        var fin = local.AddMinutes(minutos);
        return inicio>DateTimeOffset.UtcNow && inicio<DateTimeOffset.UtcNow.AddDays(90)
            && minutos is >=30 and <=180 && personas is >=1 and <=12
            && local.Date==fin.Date && local.Hour>=8 && fin.TimeOfDay<=TimeSpan.FromHours(22);
    }
    public async Task<Respuesta<List<TMesaDisponible>>> ActivasAsync(int usuarioId, CancellationToken cancellationToken)
    {
        if (!await PuedeConsultar(usuarioId,cancellationToken))
        {
            return Error<List<TMesaDisponible>>("No tiene permiso para consultar mesas.",403);
        }
        return await _datos.ActivasAsync(cancellationToken);
    }
    public async Task<Respuesta<List<TReservacionActivaMesa>>> ReservacionesActivasAsync(DateOnly fecha, int usuarioId, CancellationToken cancellationToken)
    {
        if (!await _autorizacion.TienePermisoAsync(usuarioId,"Pedidos.Gestionar",cancellationToken))
        {
            return Error<List<TReservacionActivaMesa>>("No tiene permiso para reservar mesas a nombre de un huésped.",403);
        }
        return await _datos.ReservacionesActivasAsync(fecha,cancellationToken);
    }
    public async Task<Respuesta<int>> ReservarParaReservacionAsync(TReservarMesaPersonal datos, int usuarioId, CancellationToken cancellationToken)
    {
        if (!await _autorizacion.TienePermisoAsync(usuarioId,"Pedidos.Gestionar",cancellationToken))
        {
            return Error<int>("No tiene permiso para reservar mesas a nombre de un huésped.",403);
        }
        datos.Observaciones=string.IsNullOrWhiteSpace(datos.Observaciones) ? null : datos.Observaciones.Trim();
        // el código de la reservación se antepone a las observaciones y la columna admite 300
        if (datos.ReservacionId<=0 || datos.MesaId<=0 || datos.SolicitudId==Guid.Empty || datos.Observaciones?.Length>250
            || !HorarioValido(datos.Inicio,datos.DuracionMinutos,datos.Personas))
        {
            return Error<int>("Revise la reservación, el horario, la mesa y la cantidad de personas.", 400);
        }
        return await _datos.ReservarParaReservacionAsync(datos,usuarioId,cancellationToken);
    }
    public async Task<Respuesta<List<TMesaDisponible>>> DisponiblesAsync(DateTimeOffset inicio, int minutos, int personas,int usuarioId, CancellationToken cancellationToken)
    {
        if (!await PuedeConsultar(usuarioId,cancellationToken))
        {
            return Error<List<TMesaDisponible>>("No tiene permiso para consultar mesas.",403);
        }
        if (!HorarioValido(inicio,minutos,personas))
        {
            return Error<List<TMesaDisponible>>("Elija una fecha futura hasta 90 días, entre 08:00 y 22:00 y de 30 a 180 minutos.",400);
        }
        return await _datos.DisponiblesAsync(inicio,minutos,personas,usuarioId,cancellationToken);
    }
    public async Task<Respuesta<int>> ReservarAsync(TReservarMesa datos,int usuarioId, CancellationToken cancellationToken)
    {
        if (!await _autorizacion.TienePermisoAsync(usuarioId,"Pedidos.Propios",cancellationToken))
        {
            return Error<int>("Solo los huéspedes pueden reservar para su propia cuenta.",403);
        }
        if (datos.MesaId<=0 || datos.SolicitudId==Guid.Empty || datos.Observaciones?.Length>300
            || !HorarioValido(datos.Inicio,datos.DuracionMinutos,datos.Personas))
        {
            return Error<int>("Revise el horario, la mesa y la cantidad de personas.", 400);
        }
        datos.Observaciones=datos.Observaciones?.Trim();
        return await _datos.ReservarAsync(datos,usuarioId,cancellationToken);
    }
    public async Task<Respuesta<List<TReservaMesa>>> ListarAsync(DateOnly fecha,int pagina,int usuarioId, CancellationToken cancellationToken)
    {
        if (!await PuedeConsultar(usuarioId,cancellationToken))
        {
            return Error<List<TReservaMesa>>("No tiene permiso para consultar reservas de mesas.",403);
        }
        if (pagina<1 || pagina>100000)
        {
            return Error<List<TReservaMesa>>("Página inválida.",400);
        }
        return await _datos.ListarAsync(fecha,pagina,usuarioId,cancellationToken);
    }
    public async Task<Respuesta<bool>> CambiarAsync(TCambiarReservaMesa datos,int usuarioId, CancellationToken cancellationToken)
    {
        if (!await PuedeConsultar(usuarioId,cancellationToken))
        {
            return Error<bool>("No tiene permiso para modificar esta reserva.",403);
        }
        if (datos.Id<=0 || datos.Version.Length!=8 || string.IsNullOrWhiteSpace(datos.Motivo) || datos.Motivo.Length>300
            || datos.Estado is not ("Cancelada" or "Atendida" or "NoAsistio")) return Error<bool>("Revise el estado y escriba un motivo de hasta 300 caracteres.",400);
        return await _datos.CambiarAsync(datos,usuarioId,cancellationToken);
    }
    private static Respuesta<T> Error<T>(string mensaje,int estado)
    {
        return new Respuesta<T>
        {
            Success = false,
            Error = mensaje,
            EstadoHttp = estado
        };
    }
}
