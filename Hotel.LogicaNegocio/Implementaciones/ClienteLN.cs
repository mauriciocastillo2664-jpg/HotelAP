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

public class ClienteLN : BaseLN<ClienteLN>, IClienteLN
{
    private readonly ICuentaAD _cuentas;

    public ClienteLN(
        IUnidadTrabajoEF unidadDeTrabajo,
        IMapper mapper,
        ILogger<ClienteLN> logger,
        ICuentaAD cuentas)
        : base(unidadDeTrabajo, logger, mapper)
    {
        _cuentas = cuentas;
    }

    public Task<Respuesta<List<TCliente>>> ListarAsync(
        int pagina = 1,
        int tamanoPagina = 20,
        CancellationToken cancellationToken = default)
    {
        return BuscarAsync(string.Empty, pagina, tamanoPagina, cancellationToken);
    }

    public async Task<Respuesta<List<TCliente>>> BuscarAsync(
        string texto,
        int pagina = 1,
        int tamanoPagina = 20,
        CancellationToken cancellationToken = default)
    {
        if (!PaginacionValida(pagina, tamanoPagina))
        {
            return Fallar<List<TCliente>>("La página debe ser positiva y el tamaño debe estar entre 1 y 100.", 400);
        }

        string filtro = texto?.Trim() ?? string.Empty;
        if (filtro.Length > 100)
        {
            return Fallar<List<TCliente>>("La búsqueda admite hasta 100 caracteres.", 400);
        }

        var consulta = _unidadDeTrabajo.Repositorio<Cliente>().Consultar();
        var palabras = filtro.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
        if (palabras.Length == 1)
        {
            consulta = consulta.Where(registro => registro.Nombres.Contains(filtro)
                || registro.Apellidos.Contains(filtro)
                || registro.Email.Contains(filtro)
                || registro.NumeroIdentificacion.Contains(filtro));
        }
        else
        {
            // Cada palabra puede estar en cualquiera de los dos campos del nombre.
            foreach (var palabra in palabras.Distinct())
            {
                consulta = consulta.Where(registro => registro.Nombres.Contains(palabra)
                    || registro.Apellidos.Contains(palabra));
            }
        }

        var nombreCompleto = string.Join(" ", palabras);
        var datos = await consulta
            .OrderByDescending(registro => registro.Nombres + " " + registro.Apellidos == nombreCompleto)
            .ThenBy(registro => registro.Nombres)
            .ThenBy(registro => registro.Id)
            .Skip((pagina - 1) * tamanoPagina)
            .Take(tamanoPagina)
            .Select(Proyectar())
            .ToListAsync(cancellationToken);

        return new Respuesta<List<TCliente>>
        {
            Data = datos
        };
    }

    public async Task<Respuesta<TCliente>> ObtenerAsync(
        int id,
        CancellationToken cancellationToken = default)
    {
        var datos = await _unidadDeTrabajo.Repositorio<Cliente>().Consultar()
            .Where(registro => registro.Id == id)
            .Select(Proyectar())
            .SingleOrDefaultAsync(cancellationToken);

        if (datos == null)
        {
            return Fallar<TCliente>("No existe el registro solicitado.", 404);
        }

        return new Respuesta<TCliente>
        {
            Data = datos
        };
    }

    public async Task<Respuesta<TCliente>> InsertarAsync(
        TCliente datos,
        CancellationToken cancellationToken = default)
    {
        string error = Validar(datos);
        if (!string.IsNullOrEmpty(error))
        {
            return Fallar<TCliente>(error, 400);
        }

        if (!await _unidadDeTrabajo.Repositorio<TipoIdentificacion>().Consultar()
            .AnyAsync(registro => registro.Id == datos.TipoIdentificacionId && registro.Activo, cancellationToken))
        {
            return Fallar<TCliente>("La referencia TipoIdentificacionId no existe o está inactiva.", 400);
        }

        if (datos.DescuentoId.HasValue && !await _unidadDeTrabajo.Repositorio<Descuento>().Consultar()
            .AnyAsync(registro => registro.Id == datos.DescuentoId && registro.Activo, cancellationToken))
        {
            return Fallar<TCliente>("La referencia DescuentoId no existe o está inactiva.", 400);
        }

        bool existe = await _unidadDeTrabajo.Repositorio<Cliente>().Consultar()
            .AnyAsync(registro => registro.Email == datos.Email.Trim() || (registro.TipoIdentificacionId == datos.TipoIdentificacionId && registro.NumeroIdentificacion == datos.NumeroIdentificacion.Trim()), cancellationToken);

        if (existe)
        {
            return Fallar<TCliente>("Ya existe un registro con esos datos únicos.", 409);
        }

        var entidad = new Cliente();

        _mapper.Map(datos, entidad);
        entidad.NumeroIdentificacion = datos.NumeroIdentificacion.Trim();
        entidad.Nombres = datos.Nombres.Trim();
        entidad.Apellidos = datos.Apellidos.Trim();
        entidad.Email = datos.Email.Trim();
        entidad.EstadoUsuarioId = 1;
        entidad.FechaRegistro = DateTime.UtcNow;
        await _unidadDeTrabajo.Repositorio<Cliente>().InsertarAsync(entidad, cancellationToken);
        await _unidadDeTrabajo.GuardarCambiosAsync(cancellationToken);
        _logger.LogInformation("Se guardó Cliente con identificador {Id}.", entidad.Id);

        return await ObtenerAsync(entidad.Id, cancellationToken);
    }

    public async Task<Respuesta<TCliente>> ModificarAsync(
        TCliente datos,
        CancellationToken cancellationToken = default)
    {
        string error = Validar(datos);
        if (!string.IsNullOrEmpty(error))
        {
            return Fallar<TCliente>(error, 400);
        }

        Respuesta<TCliente>? fallo = null;
        await _unidadDeTrabajo.EjecutarEnTransaccionAsync(async token =>
        {
            await _cuentas.BloquearIdentificadoresAsync(token);
            int? usuarioVinculadoId = await _unidadDeTrabajo.Repositorio<Usuario>().Consultar()
                .Where(usuario => usuario.ClienteId == datos.Id)
                .Select(usuario => (int?)usuario.Id)
                .SingleOrDefaultAsync(token);

            if (usuarioVinculadoId.HasValue)
            {
                var usuario = await _cuentas.BloquearUsuarioAsync(usuarioVinculadoId.Value, token);
                if (usuario == null)
                {
                    fallo = Fallar<TCliente>("La cuenta vinculada cambió. Vuelva a consultar el cliente.", 409);
                    return;
                }
            }

            var entidad = await _cuentas.BloquearClienteAsync(datos.Id, token);
            if (entidad == null)
            {
                fallo = Fallar<TCliente>("No existe el registro a modificar.", 404);
                return;
            }

            if (datos.RowVersion == null || !datos.RowVersion.SequenceEqual(entidad.RowVersion))
            {
                fallo = Fallar<TCliente>("El registro cambió. Actualice los datos antes de modificarlo.", 409);
                return;
            }

            if (usuarioVinculadoId.HasValue)
            {
                bool cambiaDatosCompartidos = datos.TipoIdentificacionId != entidad.TipoIdentificacionId
                    || datos.NumeroIdentificacion.Trim() != entidad.NumeroIdentificacion
                    || datos.Nombres.Trim() != entidad.Nombres
                    || datos.Apellidos.Trim() != entidad.Apellidos
                    || datos.Email.Trim() != entidad.Email
                    || (datos.Telefono ?? string.Empty).Trim() != (entidad.Telefono ?? string.Empty).Trim();

                if (cambiaDatosCompartidos)
                {
                    fallo = Fallar<TCliente>(
                        "Editá los datos compartidos desde Cuenta o Perfil para mantener la información sincronizada.",
                        409);
                    return;
                }
            }

            bool tipoValido = await _unidadDeTrabajo.Repositorio<TipoIdentificacion>().Consultar()
                .AnyAsync(registro => registro.Id == datos.TipoIdentificacionId && registro.Activo, token);
            if (!tipoValido)
            {
                fallo = Fallar<TCliente>("La referencia TipoIdentificacionId no existe o está inactiva.", 400);
                return;
            }

            if (datos.DescuentoId.HasValue)
            {
                bool descuentoValido = await _unidadDeTrabajo.Repositorio<Descuento>().Consultar()
                    .AnyAsync(registro => registro.Id == datos.DescuentoId && registro.Activo, token);
                if (!descuentoValido)
                {
                    fallo = Fallar<TCliente>("La referencia DescuentoId no existe o está inactiva.", 400);
                    return;
                }
            }

            bool existe = await _unidadDeTrabajo.Repositorio<Cliente>().Consultar()
                .AnyAsync(registro => registro.Id != datos.Id
                    && (registro.Email == datos.Email.Trim()
                        || (registro.TipoIdentificacionId == datos.TipoIdentificacionId
                            && registro.NumeroIdentificacion == datos.NumeroIdentificacion.Trim())), token);
            if (existe)
            {
                fallo = Fallar<TCliente>("Ya existe un registro con esos datos únicos.", 409);
                return;
            }

            if (!usuarioVinculadoId.HasValue)
            {
                _mapper.Map(datos, entidad);
                entidad.NumeroIdentificacion = datos.NumeroIdentificacion.Trim();
                entidad.Nombres = datos.Nombres.Trim();
                entidad.Apellidos = datos.Apellidos.Trim();
                entidad.Email = datos.Email.Trim();
            }
            else
            {
                entidad.Nacionalidad = datos.Nacionalidad;
                entidad.FechaNacimiento = datos.FechaNacimiento;
                entidad.Preferencias = datos.Preferencias;
                entidad.DescuentoId = datos.DescuentoId;
            }

            _unidadDeTrabajo.Repositorio<Cliente>().Modificar(entidad);
        }, cancellationToken);

        if (fallo != null)
        {
            return fallo;
        }

        _logger.LogInformation("Se modificó Cliente con identificador {Id}.", datos.Id);
        return await ObtenerAsync(datos.Id, cancellationToken);
    }

    private static string Validar(TCliente datos)
    {
        if (datos == null)
        {
            return "Los datos del registro son obligatorios.";
        }

        if (string.IsNullOrWhiteSpace(datos.NumeroIdentificacion) || datos.NumeroIdentificacion.Trim().Length > 30)
        {
            return "NumeroIdentificacion es obligatorio y admite hasta 30 caracteres.";
        }

        if (string.IsNullOrWhiteSpace(datos.Nombres) || datos.Nombres.Trim().Length > 100)
        {
            return "Nombres es obligatorio y admite hasta 100 caracteres.";
        }

        if (string.IsNullOrWhiteSpace(datos.Apellidos) || datos.Apellidos.Trim().Length > 100)
        {
            return "Apellidos es obligatorio y admite hasta 100 caracteres.";
        }

        if (datos.Nacionalidad?.Length > 50)
        {
            return "Nacionalidad admite hasta 50 caracteres.";
        }

        if (string.IsNullOrWhiteSpace(datos.Email) || datos.Email.Trim().Length > 150)
        {
            return "Email es obligatorio y admite hasta 150 caracteres.";
        }

        if (datos.Telefono?.Length > 20)
        {
            return "Telefono admite hasta 20 caracteres.";
        }

        if (datos.Preferencias?.Length > 300)
        {
            return "Preferencias admite hasta 300 caracteres.";
        }

        if (!System.Net.Mail.MailAddress.TryCreate(datos.Email, out var correo) || correo.Address != datos.Email.Trim())
        {
            return "Indique un correo electrónico válido.";
        }

        if (datos.FechaNacimiento > DateOnly.FromDateTime(DateTime.Today))
        {
            return "La fecha de nacimiento no puede estar en el futuro.";
        }

        return string.Empty;
    }

    private static Expression<Func<Cliente, TCliente>> Proyectar()
    {
        return registro => new TCliente
        {
            Id = registro.Id,
            TipoIdentificacionId = registro.TipoIdentificacionId,
            NumeroIdentificacion = registro.NumeroIdentificacion,
            Nombres = registro.Nombres,
            Apellidos = registro.Apellidos,
            Nacionalidad = registro.Nacionalidad,
            Email = registro.Email,
            Telefono = registro.Telefono,
            FechaNacimiento = registro.FechaNacimiento,
            Preferencias = registro.Preferencias,
            DescuentoId = registro.DescuentoId,
            EstadoUsuarioId = registro.EstadoUsuarioId,
            FechaRegistro = registro.FechaRegistro,
            RowVersion = registro.RowVersion
        };
    }
}
