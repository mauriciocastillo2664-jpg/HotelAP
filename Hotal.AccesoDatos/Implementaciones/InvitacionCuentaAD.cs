using Hotel.AccesoDatos.Contexto;
using Hotel.Dominio.Entidades;
using Hotel.Dominio.InterfacesAD;
using Hotel.Utilitarios;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;
using System.Net.Mail;

namespace Hotel.AccesoDatos.Implementaciones;

public class InvitacionCuentaAD : IInvitacionCuentaAD
{
    private const string TipoToken = "VerificacionCorreo";
    private const string TipoCorreo = "VerificacionCuenta";
    private const string EstadoPendiente = "PendienteVerificacion";
    private readonly HotelContext _contexto;
    private readonly ICuentaAD _cuentas;
    private readonly IContrasenaAD _contrasenas;
    private readonly ITokenAD _tokens;
    private readonly IProteccionCorreoAD _proteccion;
    private readonly IEnvioCorreoAD _envio;
    private readonly string _remitente;
    private readonly Uri? _urlBase;
    private readonly Uri? _urlRegistro;
    private readonly bool _registroHabilitado;
    private readonly int _minutosVigencia;
    private readonly int _segundosEntreSolicitudes;
    private readonly bool _configuracionValida;

    public InvitacionCuentaAD(
        HotelContext contexto,
        ICuentaAD cuentas,
        IContrasenaAD contrasenas,
        ITokenAD tokens,
        IProteccionCorreoAD proteccion,
        IEnvioCorreoAD envio,
        IConfiguration configuracion,
        IHostEnvironment entorno)
    {
        _contexto = contexto;
        _cuentas = cuentas;
        _contrasenas = contrasenas;
        _tokens = tokens;
        _proteccion = proteccion;
        _envio = envio;
        _remitente = configuracion["Correo:Remitente"] ?? string.Empty;
        _minutosVigencia = LeerEntero(configuracion, "Invitaciones:MinutosVigencia", 60, 1, 1440);
        _segundosEntreSolicitudes = LeerEntero(configuracion, "Invitaciones:SegundosEntreSolicitudes", 60, 1, 300);

        bool permiteHttpLocal = entorno.IsDevelopment()
            && bool.TryParse(configuracion["Invitaciones:PermitirHttpLocal"], out bool permiteHttp)
            && permiteHttp;
        bool urlValida = Uri.TryCreate(configuracion["Invitaciones:UrlBase"], UriKind.Absolute, out var direccion)
            && string.IsNullOrEmpty(direccion.UserInfo)
            && string.IsNullOrEmpty(direccion.Query)
            && string.IsNullOrEmpty(direccion.Fragment)
            && (direccion.Scheme == Uri.UriSchemeHttps
                || (permiteHttpLocal && direccion.Scheme == Uri.UriSchemeHttp && direccion.IsLoopback));
        _urlBase = urlValida ? direccion : null;
        bool httpRegistroLocal = entorno.IsDevelopment()
            && bool.TryParse(configuracion["RegistroClientes:PermitirHttpLocal"], out bool httpRegistro)
            && httpRegistro;
        bool urlRegistroValida = Uri.TryCreate(configuracion["RegistroClientes:UrlActivacion"], UriKind.Absolute, out var urlRegistro)
            && string.IsNullOrEmpty(urlRegistro.UserInfo) && string.IsNullOrEmpty(urlRegistro.Query)
            && string.IsNullOrEmpty(urlRegistro.Fragment)
            && (urlRegistro.Scheme == Uri.UriSchemeHttps
                || (httpRegistroLocal && urlRegistro.Scheme == Uri.UriSchemeHttp && urlRegistro.IsLoopback));
        _urlRegistro = urlRegistroValida ? urlRegistro : null;
        _registroHabilitado = bool.TryParse(configuracion["RegistroClientes:Habilitado"], out bool registroHabilitado)
            && registroHabilitado && urlRegistroValida;

        bool remitenteValido = _remitente.Length <= 150
            && MailAddress.TryCreate(_remitente, out var direccionRemitente)
            && string.Equals(direccionRemitente.Address, _remitente, StringComparison.OrdinalIgnoreCase);
        bool habilitadas = bool.TryParse(configuracion["Invitaciones:Habilitadas"], out bool habilitada)
            && habilitada;
        _configuracionValida = habilitadas && urlValida && remitenteValido
            && _minutosVigencia > 0 && _segundosEntreSolicitudes > 0;
    }

    public bool EstaConfigurada => _configuracionValida && _envio.EstaConfigurado;

    public bool RegistroEstaConfigurado => _registroHabilitado && _envio.EstaConfigurado
        && _minutosVigencia > 0 && !string.IsNullOrWhiteSpace(_remitente) && _remitente.Length <= 150
        && MailAddress.TryCreate(_remitente, out var correo)
        && string.Equals(correo.Address, _remitente, StringComparison.OrdinalIgnoreCase);

    public Task PrepararRegistroAsync(int usuarioId, CancellationToken cancellationToken = default)
    {
        return PrepararCorreoAsync(usuarioId, usuarioId, esRegistro: true, cancellationToken);
    }

    public string CrearHashInicial()
    {
        // Este secreto aleatorio nunca se entrega: la cuenta no tiene una contraseña inicial conocida.
        return _contrasenas.GenerarHash(_tokens.CrearRefreshToken());
    }

    public Task PrepararEnvioAsync(
        int usuarioId,
        int responsableId,
        CancellationToken cancellationToken = default)
    {
        return PrepararCorreoAsync(usuarioId, responsableId, esRegistro: false, cancellationToken);
    }

    private async Task PrepararCorreoAsync(
        int usuarioId, int responsableId, bool esRegistro, CancellationToken cancellationToken)
    {
        if (_contexto.Database.CurrentTransaction == null)
        {
            throw new InvalidOperationException("Preparar la invitación requiere la transacción de la cuenta.");
        }
        if (esRegistro ? !RegistroEstaConfigurado : !EstaConfigurada)
        {
            throw new InvalidOperationException("El servicio de invitaciones requiere configuración del servidor.");
        }

        var usuario = await _contexto.Usuarios.AsNoTracking()
            .Where(registro => registro.Id == usuarioId
                && registro.EstadoUsuario.Nombre == EstadoPendiente
                && !registro.EstadoUsuario.PermiteAcceso)
            .SingleOrDefaultAsync(cancellationToken);
        if (usuario == null)
        {
            throw new InvalidOperationException("La invitación requiere una cuenta pendiente de verificación.");
        }

        int tipoCorreoId = await _contexto.TiposCorreo.AsNoTracking()
            .Where(tipo => tipo.Nombre == TipoCorreo)
            .Select(tipo => tipo.Id)
            .SingleOrDefaultAsync(cancellationToken);
        int pendienteId = await ObtenerEstadoCorreoAsync("Pendiente", cancellationToken);
        int fallidoId = await ObtenerEstadoCorreoAsync("Fallido", cancellationToken);
        if (tipoCorreoId == 0 || pendienteId == 0 || fallidoId == 0)
        {
            throw new InvalidOperationException("Falta configurar los catálogos de correos de invitación.");
        }

        DateTime ahoraUtc = DateTime.UtcNow;
        await InvalidarTokensAsync(usuarioId, ahoraUtc, cancellationToken);
        await CancelarCorreosPendientesAsync(
            usuarioId, tipoCorreoId, pendienteId, fallidoId,
            "Invitación anterior invalidada.", cancellationToken);

        string tokenPlano = _tokens.CrearRefreshToken();
        int minutosVigencia = await ParametrosCorreoAD.MinutosInvitacionAsync(_contexto, _minutosVigencia, cancellationToken);
        string nombreHotel = await ParametrosCorreoAD.NombreHotelAsync(_contexto, cancellationToken);
        string enlace = (esRegistro ? _urlRegistro! : _urlBase!).AbsoluteUri + "#token=" + Uri.EscapeDataString(tokenPlano);
        string introduccion = esRegistro
            ? $"Solicitaste una cuenta de huésped en {nombreHotel}.\n\n"
            : $"La administración de {nombreHotel} creó una cuenta para usted.\n\n";
        string cuerpo = introduccion
            + "Su nombre de usuario es: " + usuario.NombreUsuario
            + "\nPara verificar su correo y establecer su primera contraseña, abra este enlace:\n"
            + enlace
            + $"\n\nEl enlace vence en {TextoVigencia(minutosVigencia)} y solo se puede usar una vez."
            + "\nSi no solicitó esta cuenta, ignore este mensaje. No comparta el enlace.";

        _contexto.TokensUsuario.Add(new TokenUsuario
        {
            UsuarioId = usuarioId,
            Tipo = TipoToken,
            TokenHash = _tokens.ObtenerHashRefreshToken(tokenPlano),
            FechaCreacion = ahoraUtc,
            FechaExpiracion = ahoraUtc.AddMinutes(minutosVigencia)
        });
        _contexto.Correos.Add(new Correo
        {
            Direccion = "Enviado",
            TipoCorreoId = tipoCorreoId,
            EstadoCorreoId = pendienteId,
            Remitente = _remitente,
            Destinatario = usuario.Email,
            Asunto = $"Cree su contraseña de {nombreHotel}",
            Cuerpo = _proteccion.Proteger(cuerpo),
            UsuarioId = usuario.Id,
            ClienteId = usuario.ClienteId,
            FechaRegistro = ahoraUtc
        });
        RegistrarAuditoria(responsableId, usuarioId, "EnviarInvitacionCuenta", ahoraUtc);
        // El alta o el reenvío confirmarán todos los cambios juntos; aquí no se guarda ni se confirma.
    }

    public async Task<Respuesta<bool>> ReenviarAsync(
        int responsableId,
        int usuarioId,
        CancellationToken cancellationToken = default)
    {
        if (!EstaConfigurada)
        {
            return Rechazar("El servicio de invitaciones requiere configuración del servidor.", 503);
        }
        if (responsableId <= 0 || usuarioId <= 0)
        {
            return Rechazar("Los identificadores de usuario deben ser positivos.", 400);
        }

        PrepararOperacion();
        try
        {
            await using var transaccion = await _contexto.Database.BeginTransactionAsync(cancellationToken);
            await _cuentas.BloquearIdentificadoresAsync(cancellationToken);
            bool autorizado = await _contexto.Usuarios.AsNoTracking()
                .AnyAsync(usuario => usuario.Id == responsableId && usuario.EstadoUsuario.PermiteAcceso
                    && (usuario.ClienteId == null || usuario.Cliente!.EstadoUsuario.PermiteAcceso)
                    && usuario.Rols.Any(rol => rol.Permisos.Any(permiso => permiso.Codigo == "Usuarios.Gestionar")),
                    cancellationToken);
            if (!autorizado)
            {
                return Rechazar("No tiene permiso para enviar invitaciones de cuentas.", 403);
            }

            var usuario = await _cuentas.BloquearUsuarioAsync(usuarioId, cancellationToken);
            if (usuario == null)
            {
                return Rechazar("No existe la cuenta solicitada.", 404);
            }
            if (!await EsCuentaPendienteAsync(usuarioId, cancellationToken))
            {
                return Rechazar("Solo se puede reenviar la invitación de una cuenta pendiente de verificación.", 409);
            }
            if (!await ClienteHabilitadoAsync(usuario.ClienteId, cancellationToken))
            {
                return Rechazar("El cliente vinculado no está habilitado para activar su cuenta.", 409);
            }

            DateTime limite = DateTime.UtcNow.AddSeconds(-_segundosEntreSolicitudes);
            bool reciente = await _contexto.TokensUsuario.AsNoTracking()
                .AnyAsync(registro => registro.UsuarioId == usuarioId && registro.Tipo == TipoToken
                    && registro.FechaCreacion > limite, cancellationToken);
            if (reciente)
            {
                return Rechazar("Espere un momento antes de volver a enviar la invitación.", 429);
            }

            await PrepararEnvioAsync(usuarioId, responsableId, cancellationToken);
            await _contexto.SaveChangesAsync(cancellationToken);
            await transaccion.CommitAsync(cancellationToken);
            return Confirmar();
        }
        catch
        {
            _contexto.ChangeTracker.Clear();
            throw;
        }
    }

    public async Task<Respuesta<bool>> AceptarAsync(
        string token,
        string nueva,
        CancellationToken cancellationToken = default)
    {
        if (!TokenValido(token))
        {
            return TokenInvalido();
        }
        if (string.IsNullOrEmpty(nueva) || nueva.Length < 12 || nueva.Length > 128)
        {
            return Rechazar("La contraseña debe tener entre 12 y 128 caracteres.", 400);
        }

        PrepararOperacion();
        string hash = _tokens.ObtenerHashRefreshToken(token);
        int? usuarioId = await _contexto.TokensUsuario.AsNoTracking()
            .Where(registro => registro.TokenHash == hash && registro.Tipo == TipoToken)
            .Select(registro => (int?)registro.UsuarioId)
            .SingleOrDefaultAsync(cancellationToken);
        if (!usuarioId.HasValue)
        {
            return TokenInvalido();
        }

        try
        {
            await using var transaccion = await _contexto.Database.BeginTransactionAsync(cancellationToken);
            // El mismo bloqueo serializa cambios de correo, reenvíos y aceptación del enlace.
            await _cuentas.BloquearIdentificadoresAsync(cancellationToken);
            var usuario = await _cuentas.BloquearUsuarioAsync(usuarioId.Value, cancellationToken);
            var invitacion = await _contexto.TokensUsuario.AsNoTracking()
                .SingleOrDefaultAsync(registro => registro.TokenHash == hash && registro.Tipo == TipoToken,
                    cancellationToken);
            DateTime ahoraUtc = DateTime.UtcNow;
            if (usuario == null || invitacion == null || invitacion.FechaUso.HasValue
                || invitacion.FechaExpiracion <= ahoraUtc
                || !await EsCuentaPendienteAsync(usuarioId.Value, cancellationToken)
                || !await ClienteHabilitadoAsync(usuario.ClienteId, cancellationToken))
            {
                return TokenInvalido();
            }

            int activoId = await _contexto.EstadosUsuario.AsNoTracking()
                .Where(estado => estado.Nombre == "Activo" && estado.PermiteAcceso)
                .Select(estado => estado.Id)
                .SingleOrDefaultAsync(cancellationToken);
            if (activoId == 0)
            {
                return Rechazar("Falta configurar el estado activo de las cuentas.", 503);
            }

            usuario.PasswordHash = _contrasenas.GenerarHash(nueva);
            usuario.EstadoUsuarioId = activoId;
            usuario.IntentosFallidos = 0;
            await InvalidarTokensAsync(usuario.Id, ahoraUtc, cancellationToken);
            await _contexto.TokensUsuario
                .Where(registro => registro.UsuarioId == usuario.Id && registro.Tipo == "RecuperarContrasena"
                    && registro.FechaUso == null)
                .ExecuteUpdateAsync(actualizacion => actualizacion.SetProperty(registro => registro.FechaUso, ahoraUtc),
                    cancellationToken);
            await _contexto.RefreshTokens
                .Where(registro => registro.UsuarioId == usuario.Id && registro.FechaRevocacion == null)
                .ExecuteUpdateAsync(actualizacion => actualizacion.SetProperty(registro => registro.FechaRevocacion, ahoraUtc),
                    cancellationToken);

            int tipoCorreoId = await _contexto.TiposCorreo.AsNoTracking()
                .Where(tipo => tipo.Nombre == TipoCorreo)
                .Select(tipo => tipo.Id)
                .SingleOrDefaultAsync(cancellationToken);
            int pendienteId = await ObtenerEstadoCorreoAsync("Pendiente", cancellationToken);
            int fallidoId = await ObtenerEstadoCorreoAsync("Fallido", cancellationToken);
            if (tipoCorreoId != 0 && pendienteId != 0 && fallidoId != 0)
            {
                await CancelarCorreosPendientesAsync(
                    usuario.Id, tipoCorreoId, pendienteId, fallidoId,
                    "Invitación ya utilizada.", cancellationToken);
            }

            RegistrarAuditoria(usuario.Id, usuario.Id, "AceptarInvitacionCuenta", ahoraUtc);
            await _contexto.SaveChangesAsync(cancellationToken);
            await transaccion.CommitAsync(cancellationToken);
            // La persona debe iniciar sesión de forma normal con la contraseña que eligió.
            return Confirmar();
        }
        catch
        {
            _contexto.ChangeTracker.Clear();
            throw;
        }
    }

    private void PrepararOperacion()
    {
        if (_contexto.Database.CurrentTransaction != null || _contexto.ChangeTracker.HasChanges())
        {
            throw new InvalidOperationException("La invitación requiere un contexto sin cambios ni otra transacción pendiente.");
        }
        _contexto.ChangeTracker.Clear();
    }

    private Task<bool> EsCuentaPendienteAsync(int usuarioId, CancellationToken cancellationToken)
    {
        return _contexto.Usuarios.AsNoTracking()
            .AnyAsync(usuario => usuario.Id == usuarioId
                && usuario.EstadoUsuario.Nombre == EstadoPendiente && !usuario.EstadoUsuario.PermiteAcceso,
                cancellationToken);
    }

    private Task<bool> ClienteHabilitadoAsync(int? clienteId, CancellationToken cancellationToken)
    {
        if (!clienteId.HasValue)
        {
            return Task.FromResult(true);
        }
        return _contexto.Clientes.AsNoTracking()
            .AnyAsync(cliente => cliente.Id == clienteId.Value && cliente.EstadoUsuario.PermiteAcceso,
                cancellationToken);
    }

    private Task<int> ObtenerEstadoCorreoAsync(string nombre, CancellationToken cancellationToken)
    {
        return _contexto.EstadosCorreo.AsNoTracking()
            .Where(estado => estado.Nombre == nombre)
            .Select(estado => estado.Id)
            .SingleOrDefaultAsync(cancellationToken);
    }

    private Task<int> InvalidarTokensAsync(int usuarioId, DateTime ahoraUtc, CancellationToken cancellationToken)
    {
        return _contexto.TokensUsuario
            .Where(registro => registro.UsuarioId == usuarioId && registro.Tipo == TipoToken && registro.FechaUso == null)
            .ExecuteUpdateAsync(actualizacion => actualizacion.SetProperty(registro => registro.FechaUso, ahoraUtc),
                cancellationToken);
    }

    private Task<int> CancelarCorreosPendientesAsync(
        int usuarioId,
        int tipoCorreoId,
        int pendienteId,
        int fallidoId,
        string motivo,
        CancellationToken cancellationToken)
    {
        return _contexto.Correos
            .Where(correo => correo.UsuarioId == usuarioId && correo.TipoCorreoId == tipoCorreoId
                && correo.Direccion == "Enviado" && correo.EstadoCorreoId == pendienteId)
            .ExecuteUpdateAsync(actualizacion => actualizacion
                .SetProperty(correo => correo.EstadoCorreoId, fallidoId)
                .SetProperty(correo => correo.Cuerpo, "Contenido de seguridad descartado.")
                .SetProperty(correo => correo.MensajeError, motivo), cancellationToken);
    }

    private void RegistrarAuditoria(int responsableId, int usuarioId, string accion, DateTime ahoraUtc)
    {
        _contexto.Auditoria.Add(new Auditoria
        {
            UsuarioId = responsableId,
            Entidad = "Usuario",
            EntidadId = usuarioId,
            Accion = accion,
            Resultado = "Exito",
            FechaUtc = ahoraUtc
        });
    }

    private static string TextoVigencia(int minutos) =>
        minutos % 60 == 0
            ? $"{minutos / 60} {(minutos == 60 ? "hora" : "horas")}"
            : $"{minutos} minutos";

    private static int LeerEntero(IConfiguration configuracion, string clave, int predeterminado, int minimo, int maximo)
    {
        string? texto = configuracion[clave];
        if (texto == null)
        {
            return predeterminado;
        }
        return int.TryParse(texto, out int valor) && valor >= minimo && valor <= maximo ? valor : 0;
    }

    private static bool TokenValido(string? token)
    {
        return token != null && token.Length >= 43 && token.Length <= 512
            && token.All(caracter => char.IsAsciiLetterOrDigit(caracter) || caracter == '-' || caracter == '_');
    }

    private static Respuesta<bool> Confirmar()
    {
        return new Respuesta<bool> { Data = true };
    }

    private static Respuesta<bool> Rechazar(string error, int estadoHttp)
    {
        return new Respuesta<bool>
        {
            Success = false,
            Error = error,
            EstadoHttp = estadoHttp
        };
    }

    private static Respuesta<bool> TokenInvalido()
    {
        return Rechazar("El enlace de invitación no es válido o ya venció.", 400);
    }
}
