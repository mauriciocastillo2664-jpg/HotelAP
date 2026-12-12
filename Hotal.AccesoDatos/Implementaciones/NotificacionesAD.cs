using Hotel.AccesoDatos.Contexto;
using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfacesAD;
using Hotel.Utilitarios;
namespace Hotel.AccesoDatos.Implementaciones;

public class NotificacionesAD(HotelContext contexto) : ConsultaOperativaAD(contexto), INotificacionesAD
{
    private const string Autorizadas = """
        FROM dbo.Notificaciones n WHERE n.UsuarioId=@usuario
        AND EXISTS(SELECT 1 FROM dbo.UsuarioRoles ur JOIN dbo.RolPermisos rp ON rp.RolId=ur.RolId
        JOIN dbo.Permisos p ON p.Id=rp.PermisoId WHERE ur.UsuarioId=@usuario AND p.Codigo=n.Permiso)
        """;
    public Task<Respuesta<TCentroNotificaciones>> ListarAsync(int usuarioId, int pagina, CancellationToken cancellationToken)
    {
        string sql = $"""
            SELECT (SELECT COUNT(*) {Autorizadas} AND n.Leida=0) TotalNoLeidas,
            JSON_QUERY((SELECT n.Id,n.Tipo,n.EntidadId,n.Mensaje,n.FechaUtc,n.Leida {Autorizadas}
            ORDER BY n.Id DESC OFFSET @salto ROWS FETCH NEXT 20 ROWS ONLY FOR JSON PATH)) Elementos
            FOR JSON PATH,WITHOUT_ARRAY_WRAPPER;
            """;
        return EjecutarAsync<TCentroNotificaciones>(sql, false, cancellationToken,
            Parametro("@usuario", usuarioId), Parametro("@salto", (pagina - 1) * 20));
    }
    public Task<Respuesta<bool>> LeerAsync(long id, int usuarioId, CancellationToken cancellationToken)
    {
        return EjecutarAsync<bool>("""
            UPDATE dbo.Notificaciones SET Leida=1 WHERE Id=@id AND UsuarioId=@usuario;
            SELECT CAST(CASE WHEN @@ROWCOUNT=1 THEN 1 ELSE 0 END AS BIT);
            """, false, cancellationToken, Parametro("@id", id), Parametro("@usuario", usuarioId));
    }
}
