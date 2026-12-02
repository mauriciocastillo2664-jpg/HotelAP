using AutoMapper;
using Hotel.Dominio.Entidades;
using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfacesAD;
using Hotel.Dominio.InterfazLN;
using Hotel.Utilitarios;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using System.Linq.Expressions;

namespace Hotel.LogicaNegocio.Implementaciones;

public class RolLN : BaseLN<RolLN>, IRolLN
{
    private readonly IAutorizacionLN _autorizacion;
    private readonly ICuentaAD _cuentas;

    public RolLN(
        IUnidadTrabajoEF unidadDeTrabajo, IMapper mapper, ILogger<RolLN> logger,
        IAutorizacionLN autorizacion, ICuentaAD cuentas)
        : base(unidadDeTrabajo, logger, mapper)
    {
        _autorizacion = autorizacion;
        _cuentas = cuentas;
    }

    // usuarioId debe obtenerse de la identidad autenticada en la capa de API.
    public async Task<Respuesta<List<TRol>>> ListarAsync(
        int usuarioId, int pagina = 1, int tamanoPagina = 20,
        CancellationToken cancellationToken = default)
    {
        if (!await _autorizacion.TienePermisoAsync(usuarioId, "Usuarios.Gestionar", cancellationToken))
        {
            return Fallar<List<TRol>>("No tenés permiso para consultar estos registros.", 403);
        }

        if (!PaginacionValida(pagina, tamanoPagina))
        {
            return Fallar<List<TRol>>("La página y el tamaño solicitados no son válidos.", 400);
        }

        var datos = await _unidadDeTrabajo.Repositorio<Rol>().Consultar()
            .OrderBy(entidad => entidad.Id)
            .Skip((pagina - 1) * tamanoPagina)
            .Take(tamanoPagina)
            .Select(Proyectar())
            .ToListAsync(cancellationToken);

        return new Respuesta<List<TRol>>
        {
            Data = datos
        };
    }

    public async Task<Respuesta<TRol>> ObtenerAsync(
        int usuarioId, int id, CancellationToken cancellationToken = default)
    {
        if (!await _autorizacion.TienePermisoAsync(usuarioId, "Usuarios.Gestionar", cancellationToken))
        {
            return Fallar<TRol>("No tenés permiso para consultar estos registros.", 403);
        }

        var datos = await _unidadDeTrabajo.Repositorio<Rol>().Consultar()
            .Where(entidad => entidad.Id == id)
            .Select(Proyectar())
            .SingleOrDefaultAsync(cancellationToken);

        if (datos == null)
        {
            return Fallar<TRol>("No existe el registro solicitado.", 404);
        }

        return new Respuesta<TRol>
        {
            Data = datos
        };
    }

    public Task<Respuesta<bool>> AsignarPermisoAsync(
        int usuarioId, int rolId, int permisoId,
        CancellationToken cancellationToken = default)
    {
        return CambiarPermisoAsync(usuarioId, rolId, permisoId, asignar: true, cancellationToken);
    }

    public Task<Respuesta<bool>> QuitarPermisoAsync(
        int usuarioId, int rolId, int permisoId,
        CancellationToken cancellationToken = default)
    {
        return CambiarPermisoAsync(usuarioId, rolId, permisoId, asignar: false, cancellationToken);
    }

    private async Task<Respuesta<bool>> CambiarPermisoAsync(
        int usuarioId, int rolId, int permisoId, bool asignar,
        CancellationToken cancellationToken)
    {
        if (rolId <= 0 || permisoId <= 0)
        {
            return Fallar<bool>("El rol y el permiso deben ser positivos.", 400);
        }

        Respuesta<bool> resultado = new() { Data = true };
        await _unidadDeTrabajo.EjecutarEnTransaccionAsync(async token =>
        {
            await _cuentas.BloquearIdentificadoresAsync(token);
            if (!await _autorizacion.TienePermisoAsync(usuarioId, "Usuarios.Gestionar", token))
            {
                resultado = Fallar<bool>("No tenés permiso para administrar roles y permisos.", 403);
                return;
            }

            var rol = await _unidadDeTrabajo.Repositorio<Rol>().Consultar(seguimiento: true)
                .Include(registro => registro.Permisos)
                .SingleOrDefaultAsync(registro => registro.Id == rolId, token);
            var permiso = await _unidadDeTrabajo.Repositorio<Permiso>()
                .ObtenerEntidadAsync(registro => registro.Id == permisoId, token);
            if (rol == null || permiso == null)
            {
                resultado = Fallar<bool>("El rol o el permiso no existe.", 404);
                return;
            }

            bool asignado = rol.Permisos.Any(registro => registro.Id == permisoId);
            if (asignado == asignar)
            {
                return;
            }

            if (!asignar && permiso.Codigo == "Usuarios.Gestionar")
            {
                bool conservaAdministrador = await _unidadDeTrabajo.Repositorio<Usuario>().Consultar()
                    .AnyAsync(usuario => usuario.EstadoUsuario.PermiteAcceso
                        && usuario.Rols.Any(otroRol => otroRol.Id != rolId
                            && otroRol.Permisos.Any(otroPermiso => otroPermiso.Codigo == "Usuarios.Gestionar")), token);
                if (!conservaAdministrador)
                {
                    resultado = Fallar<bool>("No podés quitar el último acceso a la administración de usuarios.", 409);
                    return;
                }
            }

            // Bloquear las cuentas en orden establece un orden común con login y renovación.
            var usuarios = await _unidadDeTrabajo.Repositorio<Usuario>().Consultar()
                .Where(usuario => usuario.Rols.Any(asignacion => asignacion.Id == rolId))
                .OrderBy(usuario => usuario.Id)
                .Select(usuario => usuario.Id)
                .ToListAsync(token);
            foreach (int identificador in usuarios)
            {
                await _cuentas.BloquearUsuarioAsync(identificador, token);
            }

            if (asignar)
            {
                rol.Permisos.Add(permiso);
            }
            else
            {
                rol.Permisos.Remove(permiso);
            }

            DateTime ahoraUtc = DateTime.UtcNow;
            var sesiones = await _unidadDeTrabajo.Repositorio<RefreshToken>().Consultar(seguimiento: true)
                .Where(sesion => usuarios.Contains(sesion.UsuarioId) && sesion.FechaRevocacion == null)
                .ToListAsync(token);
            foreach (var sesion in sesiones)
            {
                sesion.FechaRevocacion = ahoraUtc;
            }

            await _unidadDeTrabajo.Repositorio<Auditoria>().InsertarAsync(new Auditoria
            {
                UsuarioId = usuarioId,
                Accion = asignar ? "AsignarPermiso" : "QuitarPermiso",
                Entidad = "Rol",
                EntidadId = rolId,
                Resultado = "Exito",
                FechaUtc = ahoraUtc
            }, token);
        }, cancellationToken);
        return resultado;
    }

    private static Expression<Func<Rol, TRol>> Proyectar()
    {
        return entidad => new TRol
        {
            Id = entidad.Id,
            Nombre = entidad.Nombre,
            Descripcion = entidad.Descripcion,
            Permisos = entidad.Permisos.OrderBy(permiso => permiso.Codigo)
                .Select(permiso => new TPermiso
                {
                    Id = permiso.Id,
                    Codigo = permiso.Codigo,
                    Descripcion = permiso.Descripcion
                }).ToList()
        };
    }
}
