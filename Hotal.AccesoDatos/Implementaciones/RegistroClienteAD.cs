using Hotel.AccesoDatos.Contexto;
using Hotel.Dominio.Entidades;
using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfacesAD;
using Hotel.Utilitarios;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace Hotel.AccesoDatos.Implementaciones;

public class RegistroClienteAD : IRegistroClienteAD
{
    private readonly HotelContext _contexto;
    private readonly ICuentaAD _cuentas;
    private readonly IInvitacionCuentaAD _invitaciones;

    public RegistroClienteAD(HotelContext contexto, ICuentaAD cuentas, IInvitacionCuentaAD invitaciones)
    {
        _contexto = contexto;
        _cuentas = cuentas;
        _invitaciones = invitaciones;
    }

    public async Task<Respuesta<bool>> RegistrarAsync(
        TRegistroCliente datos,
        CancellationToken cancellationToken = default)
    {
        if (!_invitaciones.RegistroEstaConfigurado)
        {
            return Rechazar("El registro por correo todavía no está disponible. Contactá a la recepción.", 503);
        }

        try
        {
            await using var transaccion = await _contexto.Database.BeginTransactionAsync(cancellationToken);
            // Se utiliza el mismo bloqueo que en la administración para serializar altas concurrentes.
            await _cuentas.BloquearIdentificadoresAsync(cancellationToken);

            bool tipoValido = await _contexto.TiposIdentificacion
                .AnyAsync(tipo => tipo.Id == datos.TipoIdentificacionId && tipo.Activo, cancellationToken);
            if (!tipoValido)
            {
                return Rechazar("Seleccioná un tipo de identificación disponible.", 400);
            }

            bool usuarioDuplicado = await _contexto.Usuarios.AnyAsync(usuario =>
                usuario.NombreUsuario == datos.NombreUsuario || usuario.Email == datos.Email
                || usuario.Email == datos.NombreUsuario || usuario.NombreUsuario == datos.Email
                || (usuario.TipoIdentificacionId == datos.TipoIdentificacionId
                    && usuario.NumeroIdentificacion == datos.NumeroIdentificacion), cancellationToken);
            bool clienteDuplicado = await _contexto.Clientes.AnyAsync(cliente =>
                cliente.Email == datos.Email
                || (cliente.TipoIdentificacionId == datos.TipoIdentificacionId
                    && cliente.NumeroIdentificacion == datos.NumeroIdentificacion), cancellationToken);
            if (usuarioDuplicado || clienteDuplicado)
            {
                // Nunca asociar un expediente existente usando únicamente datos enviados desde internet.
                return RegistroDuplicado();
            }

            int activoId = await _contexto.EstadosUsuario
                .Where(estado => estado.Nombre == "Activo" && estado.PermiteAcceso)
                .Select(estado => estado.Id).SingleOrDefaultAsync(cancellationToken);
            int pendienteId = await _contexto.EstadosUsuario
                .Where(estado => estado.Nombre == "PendienteVerificacion" && !estado.PermiteAcceso)
                .Select(estado => estado.Id).SingleOrDefaultAsync(cancellationToken);
            var rol = await _contexto.Roles.Include(registro => registro.Permisos)
                .SingleOrDefaultAsync(registro => registro.Nombre == "Huesped", cancellationToken);

            string[] permisosCliente = ["Perfil.Propio", "Habitaciones.Leer", "Reservaciones.Propias", "Pedidos.Propios"];
            if (activoId == 0 || pendienteId == 0 || rol == null
                || !rol.Permisos.Select(permiso => permiso.Codigo)
                    .ToHashSet(StringComparer.Ordinal).SetEquals(permisosCliente))
            {
                return Rechazar("El registro de clientes requiere revisar la configuración del servidor.", 503);
            }

            var cliente = new Cliente
            {
                TipoIdentificacionId = datos.TipoIdentificacionId,
                NumeroIdentificacion = datos.NumeroIdentificacion,
                Nombres = datos.Nombres,
                Apellidos = datos.Apellidos,
                Email = datos.Email,
                Telefono = datos.Telefono,
                EstadoUsuarioId = activoId,
                FechaRegistro = DateTime.UtcNow
            };
            _contexto.Clientes.Add(cliente);

            var usuario = new Usuario
            {
                TipoIdentificacionId = datos.TipoIdentificacionId,
                NumeroIdentificacion = datos.NumeroIdentificacion,
                NombreUsuario = datos.NombreUsuario,
                Email = datos.Email,
                Nombres = datos.Nombres,
                Apellidos = datos.Apellidos,
                Telefono = datos.Telefono,
                Cliente = cliente,
                EstadoUsuarioId = pendienteId,
                PasswordHash = _invitaciones.CrearHashInicial(),
                FechaCreacion = DateTime.UtcNow
            };
            usuario.Rols.Add(rol);
            _contexto.Usuarios.Add(usuario);
            await _contexto.SaveChangesAsync(cancellationToken);

            _contexto.Auditoria.Add(new Auditoria
            {
                UsuarioId = usuario.Id,
                Entidad = "Usuario",
                EntidadId = usuario.Id,
                Accion = "RegistroPublicoCliente",
                Resultado = "Exito",
                FechaUtc = DateTime.UtcNow
            });
            await _invitaciones.PrepararRegistroAsync(usuario.Id, cancellationToken);
            await _contexto.SaveChangesAsync(cancellationToken);
            await transaccion.CommitAsync(cancellationToken);
            return Confirmar();
        }
        catch (DbUpdateException error) when (error.InnerException is SqlException sql && sql.Number is 2601 or 2627)
        {
            _contexto.ChangeTracker.Clear();
            return RegistroDuplicado();
        }
        catch
        {
            _contexto.ChangeTracker.Clear();
            throw;
        }
    }

    public async Task<Respuesta<bool>> ReenviarAsync(string email, CancellationToken cancellationToken = default)
    {
        if (!_invitaciones.RegistroEstaConfigurado)
        {
            return Rechazar("El registro por correo todavía no está disponible. Contactá a la recepción.", 503);
        }
        try
        {
            await using var transaccion = await _contexto.Database.BeginTransactionAsync(cancellationToken);
            await _cuentas.BloquearIdentificadoresAsync(cancellationToken);
            var usuario = await _contexto.Usuarios.AsNoTracking()
                .Where(registro => registro.Email == email && registro.ClienteId != null
                    && registro.EstadoUsuario.Nombre == "PendienteVerificacion"
                    && !registro.EstadoUsuario.PermiteAcceso
                    && registro.Rols.Count == 1 && registro.Rols.Any(rol => rol.Nombre == "Huesped")
                    && _contexto.Auditoria.Any(auditoria => auditoria.Entidad == "Usuario"
                        && auditoria.EntidadId == registro.Id && auditoria.Accion == "RegistroPublicoCliente"))
                .Select(registro => new { registro.Id }).SingleOrDefaultAsync(cancellationToken);

            if (usuario == null)
            {
                return Confirmar();
            }
            // Mismo mensaje exista o no la cuenta; limita correos repetidos sin revelar su estado.
            DateTime limite = DateTime.UtcNow.AddMinutes(-5);
            bool reciente = await _contexto.TokensUsuario.AnyAsync(token => token.UsuarioId == usuario.Id
                && token.Tipo == "VerificacionCorreo" && token.FechaCreacion > limite, cancellationToken);
            if (!reciente)
            {
                await _invitaciones.PrepararRegistroAsync(usuario.Id, cancellationToken);
                await _contexto.SaveChangesAsync(cancellationToken);
                await transaccion.CommitAsync(cancellationToken);
            }
            return Confirmar();
        }
        catch
        {
            _contexto.ChangeTracker.Clear();
            throw;
        }
    }

    public async Task<Respuesta<List<TTipoIdentificacion>>> TiposIdentificacionAsync(
        CancellationToken cancellationToken = default)
    {
        var tipos = await _contexto.TiposIdentificacion.AsNoTracking()
            .Where(tipo => tipo.Activo).OrderBy(tipo => tipo.Nombre)
            .Select(tipo => new TTipoIdentificacion
            {
                Id = tipo.Id,
                Nombre = tipo.Nombre,
                Activo = true
            }).ToListAsync(cancellationToken);
        return new Respuesta<List<TTipoIdentificacion>> { Data = tipos };
    }

    private static Respuesta<bool> Confirmar()
    {
        return new Respuesta<bool> { Data = true, EstadoHttp = 202 };
    }

    private static Respuesta<bool> RegistroDuplicado()
    {
        return Rechazar("No se puede crear una cuenta con esos datos. Si ya sos cliente, recuperá tu acceso o contactá a la recepción.", 409);
    }

    private static Respuesta<bool> Rechazar(string mensaje, int estadoHttp)
    {
        return new Respuesta<bool> { Success = false, Error = mensaje, EstadoHttp = estadoHttp };
    }
}
