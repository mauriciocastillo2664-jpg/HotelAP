using AutoMapper;
using Hotel.Dominio.Entidades;
using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfacesAD;
using Hotel.Dominio.InterfazLN;
using Hotel.Utilitarios;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using System.ComponentModel.DataAnnotations;

namespace Hotel.LogicaNegocio.Implementaciones;

public class PerfilLN : BaseLN<PerfilLN>, IPerfilLN
{
    private readonly IAutorizacionLN _autorizacion;
    private readonly ICuentaAD _cuentas;

    public PerfilLN(
        IUnidadTrabajoEF unidadDeTrabajo,
        IMapper mapper,
        ILogger<PerfilLN> logger,
        IAutorizacionLN autorizacion,
        ICuentaAD cuentas)
        : base(unidadDeTrabajo, logger, mapper)
    {
        _autorizacion = autorizacion;
        _cuentas = cuentas;
    }

    // usuarioId procede de sub en el JWT. El cliente asociado se resuelve en la base.
    public async Task<Respuesta<TPerfil>> ObtenerAsync(
        int usuarioId,
        CancellationToken cancellationToken = default)
    {
        if (!await _autorizacion.TienePermisoAsync(usuarioId, "Perfil.Propio", cancellationToken))
        {
            return Fallar<TPerfil>("No tenés permiso para consultar el perfil.", 403);
        }

        var perfil = await _unidadDeTrabajo.Repositorio<Usuario>().Consultar()
            .Where(usuario => usuario.Id == usuarioId
                && (usuario.ClienteId == null || usuario.Cliente!.EstadoUsuario.PermiteAcceso))
            .Select(usuario => new TPerfil
            {
                UsuarioId = usuario.Id,
                ClienteId = usuario.ClienteId,
                NombreUsuario = usuario.NombreUsuario,
                TipoIdentificacionId = usuario.TipoIdentificacionId,
                NumeroIdentificacion = usuario.NumeroIdentificacion,
                Nombres = usuario.Nombres,
                Apellidos = usuario.Apellidos,
                Email = usuario.Email,
                Telefono = usuario.Telefono,
                Nacionalidad = usuario.Cliente == null ? null : usuario.Cliente.Nacionalidad,
                FechaNacimiento = usuario.Cliente == null ? null : usuario.Cliente.FechaNacimiento,
                Preferencias = usuario.Cliente == null ? null : usuario.Cliente.Preferencias,
                UsuarioRowVersion = usuario.RowVersion,
                ClienteRowVersion = usuario.Cliente == null ? null : usuario.Cliente.RowVersion
            })
            .SingleOrDefaultAsync(cancellationToken);

        if (perfil == null)
        {
            return Fallar<TPerfil>("El perfil no está disponible para esta cuenta.", 403);
        }

        return new Respuesta<TPerfil>
        {
            Data = perfil
        };
    }

    public async Task<Respuesta<TPerfil>> ActualizarAsync(
        int usuarioId,
        TActualizarPerfil datos,
        CancellationToken cancellationToken = default)
    {
        if (!await _autorizacion.TienePermisoAsync(usuarioId, "Perfil.Propio", cancellationToken))
        {
            return Fallar<TPerfil>("No tenés permiso para modificar el perfil.", 403);
        }

        string error = Validar(datos);
        if (!string.IsNullOrEmpty(error))
        {
            return Fallar<TPerfil>(error, 400);
        }

        Respuesta<TPerfil>? rechazo = null;
        await _unidadDeTrabajo.EjecutarEnTransaccionAsync(async token =>
        {
            // Orden común con administración de cuentas y login: identificadores, usuario, cliente.
            await _cuentas.BloquearIdentificadoresAsync(token);
            var usuario = await _cuentas.BloquearUsuarioAsync(usuarioId, token);
            if (usuario == null || !await _autorizacion.TienePermisoAsync(usuarioId, "Perfil.Propio", token))
            {
                rechazo = Fallar<TPerfil>("El perfil no está disponible para esta cuenta.", 403);
                return;
            }

            if (!usuario.RowVersion.SequenceEqual(datos.UsuarioRowVersion))
            {
                rechazo = Fallar<TPerfil>("La cuenta cambió. Consultá nuevamente tu perfil antes de guardar.", 409);
                return;
            }

            Cliente? cliente = null;
            if (usuario.ClienteId.HasValue)
            {
                cliente = await _cuentas.BloquearClienteAsync(usuario.ClienteId.Value, token);
                bool clienteActivo = await _unidadDeTrabajo.Repositorio<Cliente>().Consultar()
                    .AnyAsync(registro => registro.Id == usuario.ClienteId
                        && registro.EstadoUsuario.PermiteAcceso, token);
                if (cliente == null || !clienteActivo)
                {
                    rechazo = Fallar<TPerfil>("El perfil de huésped no está disponible.", 403);
                    return;
                }

                if (datos.ClienteRowVersion == null || datos.ClienteRowVersion.Length != 8)
                {
                    rechazo = Fallar<TPerfil>("Enviá la versión actual del perfil de huésped.", 400);
                    return;
                }

                if (!cliente.RowVersion.SequenceEqual(datos.ClienteRowVersion))
                {
                    rechazo = Fallar<TPerfil>("El perfil de huésped cambió. Consultalo nuevamente antes de guardar.", 409);
                    return;
                }
            }
            else if (datos.Nacionalidad != null || datos.FechaNacimiento.HasValue
                || datos.Preferencias != null || datos.ClienteRowVersion != null)
            {
                rechazo = Fallar<TPerfil>("Esta cuenta no tiene un perfil de huésped asociado.", 400);
                return;
            }

            string correo = datos.Email.Trim();
            bool correoOcupado = await _unidadDeTrabajo.Repositorio<Usuario>().Consultar()
                .AnyAsync(registro => registro.Id != usuarioId
                    && (registro.Email == correo || registro.NombreUsuario == correo), token);
            bool correoClienteOcupado = await _unidadDeTrabajo.Repositorio<Cliente>().Consultar()
                .AnyAsync(registro => registro.Email == correo
                    && (usuario.ClienteId == null || registro.Id != usuario.ClienteId.Value), token);
            if (correoOcupado || correoClienteOcupado)
            {
                rechazo = Fallar<TPerfil>("El correo ya está asociado a otra cuenta o cliente.", 409);
                return;
            }

            string nombres = datos.Nombres.Trim();
            string apellidos = datos.Apellidos.Trim();
            string? telefono = NormalizarOpcional(datos.Telefono);
            bool cambioIdentidad = usuario.Email != correo || usuario.Nombres != nombres
                || usuario.Apellidos != apellidos || usuario.Telefono != telefono;
            usuario.Nombres = nombres;
            usuario.Apellidos = apellidos;
            usuario.Email = correo;
            usuario.Telefono = telefono;

            if (cliente != null)
            {
                cliente.Nombres = nombres;
                cliente.Apellidos = apellidos;
                cliente.Email = correo;
                cliente.Telefono = telefono;
                cliente.Nacionalidad = NormalizarOpcional(datos.Nacionalidad);
                cliente.FechaNacimiento = datos.FechaNacimiento;
                cliente.Preferencias = NormalizarOpcional(datos.Preferencias);
            }

            DateTime ahoraUtc = DateTime.UtcNow;
            if (cambioIdentidad)
            {
                var sesiones = await _unidadDeTrabajo.Repositorio<RefreshToken>()
                    .Consultar(seguimiento: true)
                    .Where(sesion => sesion.UsuarioId == usuarioId && sesion.FechaRevocacion == null)
                    .ToListAsync(token);
                foreach (var sesion in sesiones)
                {
                    sesion.FechaRevocacion = ahoraUtc;
                }
            }

            await _unidadDeTrabajo.Repositorio<Auditoria>().InsertarAsync(new Auditoria
            {
                UsuarioId = usuarioId,
                Accion = "ActualizarPerfilPropio",
                Entidad = "Usuario",
                EntidadId = usuarioId,
                Resultado = "Exito",
                FechaUtc = ahoraUtc
            }, token);
        }, cancellationToken);

        if (rechazo != null)
        {
            return rechazo;
        }

        _logger.LogInformation("Se actualizó el perfil del usuario {UsuarioId}.", usuarioId);
        return await ObtenerAsync(usuarioId, cancellationToken);
    }

    private static string Validar(TActualizarPerfil? datos)
    {
        if (datos == null)
        {
            return "Enviá los datos del perfil.";
        }

        if (string.IsNullOrWhiteSpace(datos.Nombres) || datos.Nombres.Trim().Length > 100
            || string.IsNullOrWhiteSpace(datos.Apellidos) || datos.Apellidos.Trim().Length > 100)
        {
            return "Los nombres y apellidos son obligatorios y admiten hasta 100 caracteres.";
        }

        if (string.IsNullOrWhiteSpace(datos.Email) || datos.Email.Trim().Length > 150
            || !new EmailAddressAttribute().IsValid(datos.Email.Trim()))
        {
            return "Ingresá un correo válido de hasta 150 caracteres.";
        }

        if (datos.Telefono?.Length > 20 || datos.Nacionalidad?.Length > 50
            || datos.Preferencias?.Length > 300)
        {
            return "Revisá la longitud del teléfono, nacionalidad o preferencias.";
        }

        if (datos.FechaNacimiento > DateOnly.FromDateTime(DateTime.Today))
        {
            return "La fecha de nacimiento no puede estar en el futuro.";
        }

        if (datos.UsuarioRowVersion == null || datos.UsuarioRowVersion.Length != 8)
        {
            return "Enviá la versión actual de la cuenta.";
        }

        return string.Empty;
    }

    private static string? NormalizarOpcional(string? valor)
    {
        if (string.IsNullOrWhiteSpace(valor))
        {
            return null;
        }

        return valor.Trim();
    }
}
