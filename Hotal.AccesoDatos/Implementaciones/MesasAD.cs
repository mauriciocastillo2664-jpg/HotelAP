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
    // estadías confirmadas o en curso que incluyen esa fecha (el día de salida todavía cuenta)
    public Task<Respuesta<List<TReservacionActivaMesa>>> ReservacionesActivasAsync(DateOnly fecha, CancellationToken cancellationToken)
    {
        return EjecutarAsync<List<TReservacionActivaMesa>>("""
            SELECT r.Id ReservacionId,r.Codigo,c.Nombres+N' '+c.Apellidos Cliente,e.Nombre Estado,
                (SELECT STRING_AGG(h.Numero,N', ') FROM dbo.ReservacionHabitaciones rh JOIN dbo.Habitaciones h ON h.Id=rh.HabitacionId
                 WHERE rh.ReservacionId=r.Id) Habitaciones
            FROM dbo.Reservaciones r JOIN dbo.Clientes c ON c.Id=r.ClienteId JOIN dbo.EstadosReservacion e ON e.Id=r.EstadoReservacionId
            WHERE r.EstadoReservacionId IN(2,3) AND r.FechaInicio<=@fecha AND r.FechaFin>=@fecha
            ORDER BY c.Nombres,c.Apellidos,r.Id FOR JSON PATH;
            """, false, cancellationToken, Parametro("@fecha", fecha.ToDateTime(TimeOnly.MinValue)));
    }
    // mismas reglas que sp_ReservarMesa, pero la mesa queda a nombre del cliente de la reservación
    public Task<Respuesta<int>> ReservarParaReservacionAsync(TReservarMesaPersonal datos, int usuarioId, CancellationToken cancellationToken)
    {
        DateTime local = datos.Inicio.ToOffset(TimeSpan.FromHours(-6)).DateTime;
        return EjecutarAsync<int>("""
            SET NOCOUNT ON; SET XACT_ABORT ON;
            BEGIN TRY
             BEGIN TRANSACTION;
             DECLARE @Id INT,@ClienteId INT,@Codigo NVARCHAR(40),@Capacidad INT;
             SELECT @Id=Id FROM dbo.ReservasMesa WITH(UPDLOCK,HOLDLOCK) WHERE UsuarioId=@UsuarioId AND SolicitudId=@SolicitudId;
             IF @Id IS NULL
             BEGIN
              SELECT @ClienteId=r.ClienteId,@Codigo=r.Codigo FROM dbo.Reservaciones r WITH(UPDLOCK,HOLDLOCK)
              WHERE r.Id=@ReservacionId AND r.EstadoReservacionId IN(2,3)
              AND r.FechaInicio<=CONVERT(DATE,@Inicio) AND r.FechaFin>=CONVERT(DATE,@Inicio);
              IF @ClienteId IS NULL THROW 50002,N'La reservación ya no está activa para esa fecha. Actualice la lista.',1;
              SELECT @Capacidad=Capacidad FROM dbo.Mesas WITH(UPDLOCK,HOLDLOCK) WHERE Id=@MesaId AND Activa=1;
              IF @Capacidad IS NULL THROW 50004,N'La mesa no existe o no está activa.',1;
              IF @Capacidad<@Personas THROW 50001,N'La mesa no tiene capacidad para esa cantidad de personas.',1;
              IF EXISTS(SELECT 1 FROM dbo.ReservasMesa WITH(UPDLOCK,HOLDLOCK) WHERE MesaId=@MesaId
                 AND Estado IN(N'Confirmada',N'Atendida') AND Inicio<@Fin AND Fin>@Inicio)
               THROW 50002,N'Alguien reservó esa mesa. Consulte la disponibilidad otra vez.',1;
              INSERT dbo.ReservasMesa(UsuarioId,ClienteId,MesaId,SolicitudId,Inicio,Fin,Personas,Observaciones)
              VALUES(@UsuarioId,@ClienteId,@MesaId,@SolicitudId,@Inicio,@Fin,@Personas,
                     N'Reservación '+@Codigo+ISNULL(N'. '+@Observaciones,N''));
              SET @Id=SCOPE_IDENTITY();
              INSERT dbo.Auditoria(UsuarioId,Accion,Entidad,EntidadId,Datos)
              VALUES(@UsuarioId,N'ReservarMesa',N'ReservaMesa',@Id,N'Reservada por el personal para '+@Codigo);
             END;
             COMMIT;
             SELECT @Id;
            END TRY
            BEGIN CATCH
             IF @@TRANCOUNT>0 ROLLBACK;
             THROW;
            END CATCH;
            """, false, cancellationToken,
            Parametro("@UsuarioId", usuarioId), Parametro("@ReservacionId", datos.ReservacionId), Parametro("@MesaId", datos.MesaId),
            Parametro("@SolicitudId", datos.SolicitudId), Parametro("@Inicio", local), Parametro("@Fin", local.AddMinutes(datos.DuracionMinutos)),
            Parametro("@Personas", datos.Personas), Parametro("@Observaciones", datos.Observaciones));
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
