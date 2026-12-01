using AutoMapper;
using Hotel.Dominio.Entidades;
using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfacesAD;
using Hotel.Dominio.InterfazLN;
using Hotel.Utilitarios;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using System.Linq.Expressions;
using System.Net.Mail;

namespace Hotel.LogicaNegocio.Implementaciones;

public class UsuarioLN : BaseLN<UsuarioLN>, IUsuarioLN
{
    private readonly IAutorizacionLN _autorizacion;
    private readonly IEstadoOperativoAD _estados;
    private readonly IContrasenaAD _contrasenas;
    private readonly ICuentaAD _cuentas;

    public UsuarioLN(
        IUnidadTrabajoEF unidadDeTrabajo, IMapper mapper, ILogger<UsuarioLN> logger,
        IAutorizacionLN autorizacion,
        IEstadoOperativoAD estados,
        IContrasenaAD contrasenas,
        ICuentaAD cuentas)
        : base(unidadDeTrabajo, logger, mapper)
    {
        _autorizacion = autorizacion;
        _estados = estados;
        _contrasenas = contrasenas;
        _cuentas = cuentas;
    }

    // usuarioId debe obtenerse de la identidad autenticada en la capa de API.
    public async Task<Respuesta<List<TUsuario>>> ListarAsync(
        int usuarioId, int pagina = 1, int tamanoPagina = 20,
        CancellationToken cancellationToken = default)
    {
        if (!await _autorizacion.TienePermisoAsync(usuarioId, "Usuarios.Gestionar", cancellationToken))
        {
            return Fallar<List<TUsuario>>("No tenés permiso para consultar estos registros.", 403);
        }

        if (!PaginacionValida(pagina, tamanoPagina))
        {
            return Fallar<List<TUsuario>>("La página y el tamaño solicitados no son válidos.", 400);
        }

        var datos = await _unidadDeTrabajo.Repositorio<Usuario>().Consultar()
            .OrderBy(entidad => entidad.Id)
            .Skip((pagina - 1) * tamanoPagina)
            .Take(tamanoPagina)
            .Select(Proyectar())
            .ToListAsync(cancellationToken);

        return new Respuesta<List<TUsuario>>
        {
            Data = datos
        };
    }

    public async Task<Respuesta<TUsuario>> ObtenerAsync(
        int usuarioId, int id, CancellationToken cancellationToken = default)
    {
        if (!await _autorizacion.TienePermisoAsync(usuarioId, "Usuarios.Gestionar", cancellationToken))
        {
            return Fallar<TUsuario>("No tenés permiso para consultar estos registros.", 403);
        }

        var datos = await _unidadDeTrabajo.Repositorio<Usuario>().Consultar()
            .Where(entidad => entidad.Id == id)
            .Select(Proyectar())
            .SingleOrDefaultAsync(cancellationToken);

        if (datos == null)
        {
            return Fallar<TUsuario>("No existe el registro solicitado.", 404);
        }

        return new Respuesta<TUsuario>
        {
            Data = datos
        };
    }

    public async Task<Respuesta<bool>> CambiarEstadoAsync(
        int usuarioId,
        int usuarioDestinoId,
        int estadoId,
        CancellationToken cancellationToken = default)
    {
        if (!await _autorizacion.TienePermisoAsync(usuarioId, "Usuarios.Gestionar", cancellationToken))
        {
            return Fallar<bool>("No tenés permiso para administrar usuarios.", 403);
        }

        if (usuarioDestinoId <= 0 || estadoId <= 0)
        {
            return Fallar<bool>("El usuario y el estado deben ser positivos.", 400);
        }

        return await _estados.CambiarEstadoUsuarioAsync(
            usuarioDestinoId, estadoId, usuarioId, cancellationToken);
    }
    public async Task<Respuesta<bool>> AsignarRolAsync(
        int usuarioId, int usuarioDestinoId, int rolId,
        CancellationToken cancellationToken = default)
    {
        if (!await _autorizacion.TienePermisoAsync(usuarioId, "Usuarios.Gestionar", cancellationToken))
        {
            return Fallar<bool>("No tenés permiso para administrar usuarios y roles.", 403);
        }

        var entidad = await _unidadDeTrabajo.Repositorio<Usuario>()
            .Consultar(seguimiento: true)
            .Include(registro => registro.Rols)
            .SingleOrDefaultAsync(registro => registro.Id == usuarioDestinoId, cancellationToken);
        var relacionado = await _unidadDeTrabajo.Repositorio<Rol>()
            .ObtenerEntidadAsync(registro => registro.Id == rolId, cancellationToken);

        if (entidad == null || relacionado == null)
        {
            return Fallar<bool>("No existe el usuario, rol o permiso solicitado.", 404);
        }

        bool asignado = entidad.Rols.Any(registro => registro.Id == rolId);

        if (!asignado)
        {
            entidad.Rols.Add(relacionado);
            var auditoria = new Auditoria
            {
                UsuarioId = usuarioId,
                Accion = "AsignarRol",
                Entidad = "Usuario",
                EntidadId = entidad.Id,
                Resultado = "Exito",
                FechaUtc = DateTime.UtcNow
            };
            await _unidadDeTrabajo.Repositorio<Auditoria>().InsertarAsync(auditoria, cancellationToken);
            await _unidadDeTrabajo.GuardarCambiosAsync(cancellationToken);
        }

        return new Respuesta<bool>
        {
            Data = true
        };
    }

    public async Task<Respuesta<bool>> QuitarRolAsync(
        int usuarioId, int usuarioDestinoId, int rolId,
        CancellationToken cancellationToken = default)
    {
        if (!await _autorizacion.TienePermisoAsync(usuarioId, "Usuarios.Gestionar", cancellationToken))
        {
            return Fallar<bool>("No tenés permiso para administrar usuarios y roles.", 403);
        }

        var entidad = await _unidadDeTrabajo.Repositorio<Usuario>()
            .Consultar(seguimiento: true)
            .Include(registro => registro.Rols)
            .SingleOrDefaultAsync(registro => registro.Id == usuarioDestinoId, cancellationToken);
        var relacionado = await _unidadDeTrabajo.Repositorio<Rol>()
            .ObtenerEntidadAsync(registro => registro.Id == rolId, cancellationToken);

        if (entidad == null || relacionado == null)
        {
            return Fallar<bool>("No existe el usuario, rol o permiso solicitado.", 404);
        }

        bool asignado = entidad.Rols.Any(registro => registro.Id == rolId);

        if (asignado)
        {
            entidad.Rols.Remove(relacionado);
            var auditoria = new Auditoria
            {
                UsuarioId = usuarioId,
                Accion = "QuitarRol",
                Entidad = "Usuario",
                EntidadId = entidad.Id,
                Resultado = "Exito",
                FechaUtc = DateTime.UtcNow
            };
            await _unidadDeTrabajo.Repositorio<Auditoria>().InsertarAsync(auditoria, cancellationToken);
            await _unidadDeTrabajo.GuardarCambiosAsync(cancellationToken);
        }

        return new Respuesta<bool>
        {
            Data = true
        };
    }


    public async Task<Respuesta<TUsuario>> InsertarAsync(
        int usuarioId,
        TCrearUsuario datos,
        CancellationToken cancellationToken = default)
    {
        if (!await _autorizacion.TienePermisoAsync(usuarioId, "Usuarios.Gestionar", cancellationToken))
        {
            return Fallar<TUsuario>("No tenés permiso para crear cuentas.", 403);
        }

        if (datos == null)
        {
            return Fallar<TUsuario>("Los datos de la cuenta son obligatorios.", 400);
        }

        string error = ValidarCampos(
            datos.TipoIdentificacionId, datos.NumeroIdentificacion, datos.NombreUsuario,
            datos.Email, datos.Nombres, datos.Apellidos, datos.Telefono, datos.ClienteId);
        if (!string.IsNullOrEmpty(error))
        {
            return Fallar<TUsuario>(error, 400);
        }

        if (string.IsNullOrEmpty(datos.Contrasena) || datos.Contrasena.Length < 12 || datos.Contrasena.Length > 128)
        {
            return Fallar<TUsuario>("La contraseña debe tener entre 12 y 128 caracteres.", 400);
        }

        datos.NombreUsuario = datos.NombreUsuario.Trim();
        datos.NumeroIdentificacion = datos.NumeroIdentificacion.Trim();
        datos.Email = datos.Email.Trim().ToLowerInvariant();
        datos.Nombres = datos.Nombres.Trim();
        datos.Apellidos = datos.Apellidos.Trim();
        datos.Telefono = NormalizarTelefono(datos.Telefono);
        string hash = _contrasenas.GenerarHash(datos.Contrasena);
        int identificadorCreado = 0;
        Respuesta<TUsuario>? fallo = null;

        await _unidadDeTrabajo.EjecutarEnTransaccionAsync(async token =>
        {
            await _cuentas.BloquearIdentificadoresAsync(token);
            if (!await TipoIdentificacionActivoAsync(datos.TipoIdentificacionId, token))
            {
                fallo = Fallar<TUsuario>("El tipo de identificación no existe o está inactivo.", 400);
                return;
            }

            if (await ExisteCuentaDuplicadaAsync(0, datos.TipoIdentificacionId, datos.NumeroIdentificacion,
                datos.NombreUsuario, datos.Email, datos.ClienteId, token))
            {
                fallo = Fallar<TUsuario>("El usuario, correo, identificación o cliente ya está asociado a otra cuenta.", 409);
                return;
            }

            if (datos.ClienteId.HasValue)
            {
                var cliente = await _cuentas.BloquearClienteAsync(datos.ClienteId.Value, token);
                if (cliente == null || !await ClienteActivoAsync(cliente, token))
                {
                    fallo = Fallar<TUsuario>("El cliente no existe o no está habilitado.", 400);
                    return;
                }

                if (!DatosCoincidenConCliente(cliente, datos.TipoIdentificacionId, datos.NumeroIdentificacion,
                    datos.Nombres, datos.Apellidos, datos.Email, datos.Telefono))
                {
                    fallo = Fallar<TUsuario>("La identificación y los datos personales deben coincidir con el cliente vinculado.", 400);
                    return;
                }
            }

            int estadoActivoId = await _unidadDeTrabajo.Repositorio<EstadoUsuario>().Consultar()
                .Where(estado => estado.Nombre == "Activo" && estado.PermiteAcceso)
                .Select(estado => estado.Id)
                .SingleOrDefaultAsync(token);
            if (estadoActivoId == 0)
            {
                fallo = Fallar<TUsuario>("Falta configurar el estado activo de las cuentas.", 400);
                return;
            }

            var entidad = new Usuario
            {
                TipoIdentificacionId = datos.TipoIdentificacionId,
                NumeroIdentificacion = datos.NumeroIdentificacion,
                NombreUsuario = datos.NombreUsuario,
                Email = datos.Email,
                Nombres = datos.Nombres,
                Apellidos = datos.Apellidos,
                Telefono = datos.Telefono,
                ClienteId = datos.ClienteId,
                PasswordHash = hash,
                EstadoUsuarioId = estadoActivoId,
                FechaCreacion = DateTime.UtcNow
            };

            await _unidadDeTrabajo.Repositorio<Usuario>().InsertarAsync(entidad, token);
            await _unidadDeTrabajo.GuardarCambiosAsync(token);
            identificadorCreado = entidad.Id;
            await RegistrarAuditoriaAsync(usuarioId, entidad.Id, "CrearUsuario", token);
        }, cancellationToken);

        if (fallo != null)
        {
            return fallo;
        }

        var resultado = await ObtenerAsync(usuarioId, identificadorCreado, cancellationToken);
        if (resultado.Success)
        {
            resultado.EstadoHttp = 201;
        }
        return resultado;
    }

    public async Task<Respuesta<TUsuario>> ModificarAsync(
        int usuarioId,
        int id,
        TModificarUsuario datos,
        CancellationToken cancellationToken = default)
    {
        if (!await _autorizacion.TienePermisoAsync(usuarioId, "Usuarios.Gestionar", cancellationToken))
        {
            return Fallar<TUsuario>("No tenés permiso para modificar cuentas.", 403);
        }

        if (datos == null || id <= 0)
        {
            return Fallar<TUsuario>("El identificador y los datos de la cuenta son obligatorios.", 400);
        }

        string error = ValidarCampos(
            datos.TipoIdentificacionId, datos.NumeroIdentificacion, datos.NombreUsuario,
            datos.Email, datos.Nombres, datos.Apellidos, datos.Telefono, datos.ClienteId);
        if (!string.IsNullOrEmpty(error))
        {
            return Fallar<TUsuario>(error, 400);
        }

        if (datos.RowVersion == null || datos.RowVersion.Length != 8)
        {
            return Fallar<TUsuario>("Enviá la versión actual de la cuenta.", 400);
        }

        if (datos.ClienteId.HasValue && (datos.ClienteRowVersion == null || datos.ClienteRowVersion.Length != 8))
        {
            return Fallar<TUsuario>("Enviá también la versión actual del cliente vinculado.", 400);
        }

        datos.NombreUsuario = datos.NombreUsuario.Trim();
        datos.NumeroIdentificacion = datos.NumeroIdentificacion.Trim();
        datos.Email = datos.Email.Trim().ToLowerInvariant();
        datos.Nombres = datos.Nombres.Trim();
        datos.Apellidos = datos.Apellidos.Trim();
        datos.Telefono = NormalizarTelefono(datos.Telefono);
        Respuesta<TUsuario>? fallo = null;

        await _unidadDeTrabajo.EjecutarEnTransaccionAsync(async token =>
        {
            await _cuentas.BloquearIdentificadoresAsync(token);
            var entidad = await _cuentas.BloquearUsuarioAsync(id, token);
            if (entidad == null)
            {
                fallo = Fallar<TUsuario>("No existe la cuenta solicitada.", 404);
                return;
            }

            if (!entidad.RowVersion.SequenceEqual(datos.RowVersion))
            {
                fallo = Fallar<TUsuario>("La cuenta cambió. Consultala nuevamente antes de modificarla.", 409);
                return;
            }

            if (!await TipoIdentificacionActivoAsync(datos.TipoIdentificacionId, token))
            {
                fallo = Fallar<TUsuario>("El tipo de identificación no existe o está inactivo.", 400);
                return;
            }

            if (await ExisteCuentaDuplicadaAsync(id, datos.TipoIdentificacionId, datos.NumeroIdentificacion,
                datos.NombreUsuario, datos.Email, datos.ClienteId, token))
            {
                fallo = Fallar<TUsuario>("El usuario, correo, identificación o cliente ya está asociado a otra cuenta.", 409);
                return;
            }

            Cliente? cliente = null;
            if (datos.ClienteId.HasValue)
            {
                cliente = await _cuentas.BloquearClienteAsync(datos.ClienteId.Value, token);
                if (cliente == null || !await ClienteActivoAsync(cliente, token))
                {
                    fallo = Fallar<TUsuario>("El cliente no existe o no está habilitado.", 400);
                    return;
                }

                if (!cliente.RowVersion.SequenceEqual(datos.ClienteRowVersion!))
                {
                    fallo = Fallar<TUsuario>("El cliente cambió. Consultá sus datos actuales antes de continuar.", 409);
                    return;
                }

                bool cambiaVinculo = entidad.ClienteId != datos.ClienteId;
                if (cambiaVinculo && !DatosCoincidenConCliente(cliente, datos.TipoIdentificacionId,
                    datos.NumeroIdentificacion, datos.Nombres, datos.Apellidos, datos.Email, datos.Telefono))
                {
                    fallo = Fallar<TUsuario>("Para vincular otro cliente, los datos personales deben coincidir con su expediente.", 400);
                    return;
                }

                bool clienteDuplicado = await _unidadDeTrabajo.Repositorio<Cliente>().Consultar()
                    .AnyAsync(otro => otro.Id != cliente.Id
                        && (otro.Email == datos.Email
                            || (otro.TipoIdentificacionId == datos.TipoIdentificacionId
                                && otro.NumeroIdentificacion == datos.NumeroIdentificacion)), token);
                if (clienteDuplicado)
                {
                    fallo = Fallar<TUsuario>("El correo o la identificación ya pertenece a otro cliente.", 409);
                    return;
                }
            }

            bool cambiaIdentidad = entidad.TipoIdentificacionId != datos.TipoIdentificacionId
                || entidad.NumeroIdentificacion != datos.NumeroIdentificacion
                || entidad.NombreUsuario != datos.NombreUsuario
                || entidad.Email != datos.Email
                || entidad.Nombres != datos.Nombres
                || entidad.Apellidos != datos.Apellidos
                || entidad.Telefono != datos.Telefono
                || entidad.ClienteId != datos.ClienteId;

            entidad.TipoIdentificacionId = datos.TipoIdentificacionId;
            entidad.NumeroIdentificacion = datos.NumeroIdentificacion;
            entidad.NombreUsuario = datos.NombreUsuario;
            entidad.Email = datos.Email;
            entidad.Nombres = datos.Nombres;
            entidad.Apellidos = datos.Apellidos;
            entidad.Telefono = datos.Telefono;
            entidad.ClienteId = datos.ClienteId;

            if (cliente != null)
            {
                cliente.TipoIdentificacionId = datos.TipoIdentificacionId;
                cliente.NumeroIdentificacion = datos.NumeroIdentificacion;
                cliente.Nombres = datos.Nombres;
                cliente.Apellidos = datos.Apellidos;
                cliente.Email = datos.Email;
                cliente.Telefono = datos.Telefono;
            }

            if (cambiaIdentidad)
            {
                DateTime ahoraUtc = DateTime.UtcNow;
                var sesiones = await _unidadDeTrabajo.Repositorio<RefreshToken>().Consultar(seguimiento: true)
                    .Where(sesion => sesion.UsuarioId == id && sesion.FechaRevocacion == null)
                    .ToListAsync(token);
                foreach (var sesion in sesiones)
                {
                    sesion.FechaRevocacion = ahoraUtc;
                }
            }

            await RegistrarAuditoriaAsync(usuarioId, id, "ModificarUsuario", token);
        }, cancellationToken);

        if (fallo != null)
        {
            return fallo;
        }

        return await ObtenerAsync(usuarioId, id, cancellationToken);
    }

    private Task<bool> TipoIdentificacionActivoAsync(int id, CancellationToken cancellationToken)
    {
        return _unidadDeTrabajo.Repositorio<TipoIdentificacion>().Consultar()
            .AnyAsync(tipo => tipo.Id == id && tipo.Activo, cancellationToken);
    }

    private Task<bool> ClienteActivoAsync(Cliente cliente, CancellationToken cancellationToken)
    {
        return _unidadDeTrabajo.Repositorio<EstadoUsuario>().Consultar()
            .AnyAsync(estado => estado.Id == cliente.EstadoUsuarioId && estado.PermiteAcceso, cancellationToken);
    }

    private Task<bool> ExisteCuentaDuplicadaAsync(
        int id,
        int tipoIdentificacionId,
        string numeroIdentificacion,
        string nombreUsuario,
        string email,
        int? clienteId,
        CancellationToken cancellationToken)
    {
        return _unidadDeTrabajo.Repositorio<Usuario>().Consultar()
            .AnyAsync(otro => otro.Id != id
                && (otro.NombreUsuario == nombreUsuario
                    || otro.Email == email
                    || otro.NombreUsuario == email
                    || otro.Email == nombreUsuario
                    || (otro.TipoIdentificacionId == tipoIdentificacionId
                        && otro.NumeroIdentificacion == numeroIdentificacion)
                    || (clienteId.HasValue && otro.ClienteId == clienteId)), cancellationToken);
    }

    private async Task RegistrarAuditoriaAsync(
        int usuarioId,
        int entidadId,
        string accion,
        CancellationToken cancellationToken)
    {
        await _unidadDeTrabajo.Repositorio<Auditoria>().InsertarAsync(new Auditoria
        {
            UsuarioId = usuarioId,
            Entidad = "Usuario",
            EntidadId = entidadId,
            Accion = accion,
            Resultado = "Exito",
            FechaUtc = DateTime.UtcNow
        }, cancellationToken);
    }

    private static bool DatosCoincidenConCliente(
        Cliente cliente,
        int tipoIdentificacionId,
        string numeroIdentificacion,
        string nombres,
        string apellidos,
        string email,
        string? telefono)
    {
        return cliente.TipoIdentificacionId == tipoIdentificacionId
            && string.Equals(cliente.NumeroIdentificacion.Trim(), numeroIdentificacion, StringComparison.OrdinalIgnoreCase)
            && string.Equals(cliente.Nombres.Trim(), nombres, StringComparison.OrdinalIgnoreCase)
            && string.Equals(cliente.Apellidos.Trim(), apellidos, StringComparison.OrdinalIgnoreCase)
            && string.Equals(cliente.Email.Trim(), email, StringComparison.OrdinalIgnoreCase)
            && NormalizarTelefono(cliente.Telefono) == telefono;
    }

    private static string? NormalizarTelefono(string? telefono)
    {
        if (string.IsNullOrWhiteSpace(telefono))
        {
            return null;
        }

        return telefono.Trim();
    }

    private static string ValidarCampos(
        int tipoIdentificacionId,
        string? numeroIdentificacion,
        string? nombreUsuario,
        string? email,
        string? nombres,
        string? apellidos,
        string? telefono,
        int? clienteId)
    {
        if (tipoIdentificacionId <= 0 || clienteId <= 0)
        {
            return "El tipo de identificación y el cliente indicado deben ser positivos.";
        }

        if (string.IsNullOrWhiteSpace(numeroIdentificacion) || numeroIdentificacion.Trim().Length > 30)
        {
            return "La identificación es obligatoria y admite hasta 30 caracteres.";
        }

        if (string.IsNullOrWhiteSpace(nombreUsuario) || nombreUsuario.Trim().Length > 50)
        {
            return "El nombre de usuario es obligatorio y admite hasta 50 caracteres.";
        }

        if (string.IsNullOrWhiteSpace(email) || email.Trim().Length > 150
            || !MailAddress.TryCreate(email.Trim(), out var direccion)
            || !string.Equals(direccion.Address, email.Trim(), StringComparison.OrdinalIgnoreCase))
        {
            return "Indicá un correo electrónico válido de hasta 150 caracteres.";
        }

        if (string.IsNullOrWhiteSpace(nombres) || nombres.Trim().Length > 100
            || string.IsNullOrWhiteSpace(apellidos) || apellidos.Trim().Length > 100)
        {
            return "Los nombres y apellidos son obligatorios y admiten hasta 100 caracteres cada uno.";
        }

        if (telefono?.Trim().Length > 20)
        {
            return "El teléfono admite hasta 20 caracteres.";
        }

        return string.Empty;
    }

    private static Expression<Func<Usuario, TUsuario>> Proyectar()
    {
        return entidad => new TUsuario
        {
            Id = entidad.Id,
            TipoIdentificacionId = entidad.TipoIdentificacionId,
            NumeroIdentificacion = entidad.NumeroIdentificacion,
            NombreUsuario = entidad.NombreUsuario,
            Email = entidad.Email,
            Nombres = entidad.Nombres,
            Apellidos = entidad.Apellidos,
            Telefono = entidad.Telefono,
            EstadoUsuarioId = entidad.EstadoUsuarioId,
            IntentosFallidos = entidad.IntentosFallidos,
            UltimoAcceso = entidad.UltimoAcceso,
            ClienteId = entidad.ClienteId,
            FechaCreacion = entidad.FechaCreacion,
            ClienteRowVersion = entidad.Cliente == null ? null : entidad.Cliente.RowVersion,
            RowVersion = entidad.RowVersion
        };
    }
}
