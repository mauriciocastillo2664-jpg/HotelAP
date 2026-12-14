using Hotel.AccesoDatos.Contexto;
using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfacesAD;
using Hotel.Utilitarios;
namespace Hotel.AccesoDatos.Implementaciones;

public class MesasAD(HotelContext contexto) : ConsultaOperativaAD(contexto), IMesasAD
{
    // para que el huésped indique en qué mesa está al pedir
    public Task<Respuesta<List<TMesaDisponible>>> ActivasAsync(CancellationToken cancellationToken)
    {
        return EjecutarAsync<List<TMesaDisponible>>("""
            SELECT m.Id,m.Nombre,m.Capacidad FROM dbo.Mesas m WHERE m.Activa=1 ORDER BY m.Id FOR JSON PATH;
            """, false, cancellationToken);
    }
    public Task<Respuesta<List<TMesaDisponible>>> DisponiblesAsync(DateTimeOffset inicio, int minutos, int personas, int usuarioId, CancellationToken cancellationToken)
    {
        DateTime local = inicio.ToOffset(TimeSpan.FromHours(-6)).DateTime;
        return EjecutarAsync<List<TMesaDisponible>>("""
            SELECT m.Id,m.Nombre,m.Capacidad FROM dbo.Mesas m
            WHERE m.Activa=1 AND m.Capacidad>=@personas AND NOT EXISTS(
                SELECT 1 FROM dbo.ReservasMesa r WHERE r.MesaId=m.Id AND r.Estado IN(N'Confirmada',N'Atendida')
                AND r.Inicio<@fin AND r.Fin>@inicio)
            ORDER BY m.Capacidad,m.Nombre FOR JSON PATH;
            """, false, cancellationToken, Parametro("@inicio", local), Parametro("@fin", local.AddMinutes(minutos)), Parametro("@personas", personas));
    }
    public Task<Respuesta<int>> ReservarAsync(TReservarMesa datos, int usuarioId, CancellationToken cancellationToken)
    {
        DateTime local = datos.Inicio.ToOffset(TimeSpan.FromHours(-6)).DateTime;
        return EjecutarAsync<int>("dbo.sp_ReservarMesa", true, cancellationToken,
            Parametro("@UsuarioId", usuarioId), Parametro("@MesaId", datos.MesaId), Parametro("@SolicitudId", datos.SolicitudId),
            Parametro("@Inicio", local), Parametro("@Fin", local.AddMinutes(datos.DuracionMinutos)),
            Parametro("@Personas", datos.Personas), Parametro("@Observaciones", datos.Observaciones));
    }
    public Task<Respuesta<List<TReservaMesa>>> ListarAsync(DateOnly fecha, int pagina, int usuarioId, CancellationToken cancellationToken)
    {
        return EjecutarAsync<List<TReservaMesa>>("""
            SELECT r.Id,r.MesaId,m.Nombre Mesa,c.Nombres+N' '+c.Apellidos Cliente,r.Inicio,r.Fin,r.Personas,r.Estado,r.Observaciones,r.Version
            FROM dbo.ReservasMesa r JOIN dbo.Mesas m ON m.Id=r.MesaId JOIN dbo.Clientes c ON c.Id=r.ClienteId
            WHERE r.Inicio>=@fecha AND r.Inicio<DATEADD(DAY,1,@fecha)
            AND (r.UsuarioId=@usuario OR EXISTS(SELECT 1 FROM dbo.UsuarioRoles ur JOIN dbo.RolPermisos rp ON rp.RolId=ur.RolId
            JOIN dbo.Permisos p ON p.Id=rp.PermisoId WHERE ur.UsuarioId=@usuario AND p.Codigo=N'Pedidos.Gestionar'))
            ORDER BY r.Inicio,r.Id OFFSET @salto ROWS FETCH NEXT 30 ROWS ONLY FOR JSON PATH;
            """, false, cancellationToken, Parametro("@fecha", fecha.ToDateTime(TimeOnly.MinValue)),
            Parametro("@usuario", usuarioId), Parametro("@salto", (pagina - 1) * 30));
    }
    public Task<Respuesta<bool>> CambiarAsync(TCambiarReservaMesa datos, int usuarioId, CancellationToken cancellationToken)
    {
        return EjecutarAsync<bool>("dbo.sp_CambiarReservaMesa", true, cancellationToken,
            Parametro("@UsuarioId", usuarioId), Parametro("@Id", datos.Id), Parametro("@Estado", datos.Estado),
            Parametro("@Version", datos.Version), Parametro("@Motivo", datos.Motivo));
    }
}
