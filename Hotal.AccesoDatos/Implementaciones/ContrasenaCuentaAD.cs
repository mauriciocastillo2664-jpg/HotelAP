using Hotel.AccesoDatos.Contexto;
using Hotel.Dominio.Entidades;
using Hotel.Dominio.InterfacesAD;
using Hotel.Utilitarios;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using System.Net.Mail;

namespace Hotel.AccesoDatos.Implementaciones;

public class ContrasenaCuentaAD : IContrasenaCuentaAD
{
    private const string TipoRecuperacion = "RecuperarContrasena";
    private readonly HotelContext _contexto;
    private readonly IContrasenaAD _contrasenas;
    private readonly ITokenAD _tokens;
    private readonly IProteccionCorreoAD _proteccion;
    private readonly IEnvioCorreoAD _envio;
    private readonly string _remitente;
    private readonly Uri? _urlBase;
    private readonly int _minutosVigencia;
    private readonly int _segundosEntreSolicitudes;
    private readonly bool _recuperacionConfigurada;

    public ContrasenaCuentaAD(
        HotelContext contexto,
        IContrasenaAD contrasenas,
        ITokenAD tokens,
        IProteccionCorreoAD proteccion,
        IEnvioCorreoAD envio,
        IConfiguration configuracion)
    {
        _contexto = contexto;
        _contrasenas = contrasenas;
        _tokens = tokens;
        _proteccion = proteccion;
        _envio = envio;
        _remitente = configuracion["Correo:Remitente"] ?? string.Empty;
        _minutosVigencia = 30;
        _segundosEntreSolicitudes = 60;
        if (int.TryParse(configuracion["Recuperacion:SegundosEntreSolicitudes"], out int segundos)
            && segundos >= 1 && segundos <= 300)
        {
            _segundosEntreSolicitudes = segundos;
        }

        string? minutos = configuracion["Recuperacion:MinutosVigencia"];
        if (minutos != null && (!int.TryParse(minutos, out _minutosVigencia)
            || _minutosVigencia < 1 || _minutosVigencia > 60))
        {
            _minutosVigencia = 0;
        }

        bool permiteHttpLocal = bool.TryParse(configuracion["Recuperacion:PermitirHttpLocal"], out bool httpLocal)
            && httpLocal;
        bool urlValida = Uri.TryCreate(configuracion["Recuperacion:UrlBase"], UriKind.Absolute, out var direccion)
            && string.IsNullOrEmpty(direccion.UserInfo)
            && string.IsNullOrEmpty(direccion.Query)
            && string.IsNullOrEmpty(direccion.Fragment)
            && (direccion.Scheme == Uri.UriSchemeHttps
                || (permiteHttpLocal && direccion.Scheme == Uri.UriSchemeHttp && direccion.IsLoopback));
        _urlBase = urlValida ? direccion : null;
        bool remitenteValido = _remitente.Length <= 150
            && MailAddress.TryCreate(_remitente, out var remitente)
            && string.Equals(remitente.Address, _remitente, StringComparison.OrdinalIgnoreCase);
        bool habilitada = bool.TryParse(configuracion["Recuperacion:Habilitada"], out bool valor) && valor;
        _recuperacionConfigurada = habilitada && urlValida && remitenteValido && _minutosVigencia > 0;
    }

    public async Task<Respuesta<bool>> CambiarAsync(
        int usuarioId,
        string actual,
        string nueva,
        CancellationToken cancellationToken = default)
    {
        string error = ValidarContrasena(nueva);
        if (usuarioId <= 0 || string.IsNullOrEmpty(actual) || actual.Length > 1024)
        {
            return Rechazar("La identidad y la contraseña actual son obligatorias.", 400);
        }

        if (error.Length > 0)
        {
            return Rechazar(error, 400);
        }

        PrepararOperacion();
        try
        {
            await using var transaccion = await _contexto.Database.BeginTransactionAsync(cancellationToken);
            var usuario = await BloquearUsuarioAsync(usuarioId, cancellationToken);
            if (usuario == null || !await PermiteAccesoAsync(usuarioId, cancellationToken))
            {
                return Rechazar("La cuenta no está habilitada para esta operación.", 403);
            }

            if (!_contrasenas.Verificar(usuario.PasswordHash, actual))
            {
                RegistrarAuditoria(usuarioId, "CambiarContrasena", "Fallido", DateTime.UtcNow);
                await _contexto.SaveChangesAsync(cancellationToken);
                await transaccion.CommitAsync(cancellationToken);
                return Rechazar("La contraseña actual no es válida.", 401);
            }

            if (_contrasenas.Verificar(usuario.PasswordHash, nueva))
            {
                return Rechazar("La nueva contraseña debe ser diferente de la actual.", 400);
            }

            DateTime ahoraUtc = DateTime.UtcNow;
            usuario.PasswordHash = _contrasenas.GenerarHash(nueva);
            usuario.IntentosFallidos = 0;
            await InvalidarCredencialesAsync(usuarioId, ahoraUtc, cancellationToken);
            RegistrarAuditoria(usuarioId, "CambiarContrasena", "Exito", ahoraUtc);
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

    public async Task<Respuesta<bool>> SolicitarRecuperacionAsync(
        string identificador,
        CancellationToken cancellationToken = default)
    {
        if (!_recuperacionConfigurada || !_envio.EstaConfigurado)
        {
            return Rechazar("El servicio de recuperación requiere configuración del servidor.", 503);
        }

        if (string.IsNullOrWhiteSpace(identificador) || identificador.Trim().Length > 150)
        {
            return Rechazar("Indicá un nombre de usuario o correo válido.", 400);
        }

        PrepararOperacion();
        string busqueda = identificador.Trim();
        int tipoCorreoId = await _contexto.TiposCorreo
            .Where(tipo => tipo.Nombre == TipoRecuperacion)
            .Select(tipo => tipo.Id)
            .SingleOrDefaultAsync(cancellationToken);
        int pendienteId = await ObtenerEstadoCorreoAsync("Pendiente", cancellationToken);
        int fallidoId = await ObtenerEstadoCorreoAsync("Fallido", cancellationToken);
        if (tipoCorreoId == 0 || pendienteId == 0 || fallidoId == 0)
        {
            return Rechazar("El servicio de recuperación requiere configuración del servidor.", 503);
        }

        // Todas las búsquedas tienen un coste de hash semejante y la misma respuesta pública.
        _contrasenas.Verificar(string.Empty, "recuperacion");
        var coincidencias = await _contexto.Usuarios.AsNoTracking()
            .Where(usuario => usuario.NombreUsuario == busqueda || usuario.Email == busqueda)
            .Select(usuario => usuario.Id)
            .Take(2)
            .ToListAsync(cancellationToken);
        if (coincidencias.Count != 1)
        {
            return Confirmar();
        }

        try
        {
            await using var transaccion = await _contexto.Database.BeginTransactionAsync(cancellationToken);
            var usuario = await BloquearUsuarioAsync(coincidencias[0], cancellationToken);
            if (usuario == null || !await PermiteAccesoAsync(usuario.Id, cancellationToken))
            {
                return Confirmar();
            }

            DateTime ahoraUtc = DateTime.UtcNow;
            DateTime limiteSolicitud = ahoraUtc.AddSeconds(-_segundosEntreSolicitudes);
            bool solicitudReciente = await _contexto.TokensUsuario.AsNoTracking()
                .AnyAsync(registro => registro.UsuarioId == usuario.Id && registro.Tipo == TipoRecuperacion
                    && registro.FechaCreacion > limiteSolicitud, cancellationToken);
            if (solicitudReciente)
            {
                return Confirmar();
            }

            await InvalidarTokensRecuperacionAsync(usuario.Id, ahoraUtc, cancellationToken);
            await CancelarCorreosPendientesAsync(usuario.Id, tipoCorreoId, pendienteId, fallidoId, cancellationToken);

            string tokenPlano = _tokens.CrearRefreshToken();
            string enlace = _urlBase!.AbsoluteUri + "#token=" + Uri.EscapeDataString(tokenPlano);
            string cuerpo = "Solicitaste recuperar tu contraseña de HotelAP.\n\n"
                + "Abrí el siguiente enlace para elegir una nueva contraseña:\n" + enlace
                + $"\n\nEl enlace vence en {_minutosVigencia} minutos y solo puede usarse una vez."
                + "\nSi no hiciste esta solicitud, podés ignorar este mensaje.";

            _contexto.TokensUsuario.Add(new TokenUsuario
            {
                UsuarioId = usuario.Id,
                Tipo = TipoRecuperacion,
                TokenHash = _tokens.ObtenerHashRefreshToken(tokenPlano),
                FechaCreacion = ahoraUtc,
                FechaExpiracion = ahoraUtc.AddMinutes(_minutosVigencia)
            });
            _contexto.Correos.Add(new Correo
            {
                Direccion = "Enviado",
                TipoCorreoId = tipoCorreoId,
                EstadoCorreoId = pendienteId,
                Remitente = _remitente,
                Destinatario = usuario.Email,
                Asunto = "Recuperación de contraseña de HotelAP",
                Cuerpo = _proteccion.Proteger(cuerpo),
                UsuarioId = usuario.Id,
                ClienteId = usuario.ClienteId,
                FechaRegistro = ahoraUtc
            });
            RegistrarAuditoria(usuario.Id, "SolicitarRecuperacion", "Exito", ahoraUtc);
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

    public async Task<Respuesta<bool>> RestablecerAsync(
        string token,
        string nueva,
        CancellationToken cancellationToken = default)
    {
        string error = ValidarContrasena(nueva);
        if (error.Length > 0)
        {
            return Rechazar(error, 400);
        }

        if (string.IsNullOrEmpty(token) || token.Length > 512)
        {
            return TokenInvalido();
        }

        PrepararOperacion();
        string hash = _tokens.ObtenerHashRefreshToken(token);
        int? usuarioId = await _contexto.TokensUsuario.AsNoTracking()
            .Where(registro => registro.TokenHash == hash && registro.Tipo == TipoRecuperacion)
            .Select(registro => (int?)registro.UsuarioId)
            .SingleOrDefaultAsync(cancellationToken);
        if (!usuarioId.HasValue)
        {
            return TokenInvalido();
        }

        try
        {
            await using var transaccion = await _contexto.Database.BeginTransactionAsync(cancellationToken);
            var usuario = await BloquearUsuarioAsync(usuarioId.Value, cancellationToken);
            var registro = await _contexto.TokensUsuario
                .SingleOrDefaultAsync(valor => valor.TokenHash == hash && valor.Tipo == TipoRecuperacion,
                    cancellationToken);
            DateTime ahoraUtc = DateTime.UtcNow;
            if (usuario == null || registro == null || registro.FechaUso.HasValue
                || registro.FechaExpiracion <= ahoraUtc
                || !await PermiteAccesoAsync(usuario.Id, cancellationToken))
            {
                return TokenInvalido();
            }

            if (_contrasenas.Verificar(usuario.PasswordHash, nueva))
            {
                return Rechazar("La nueva contraseña debe ser diferente de la actual.", 400);
            }

            usuario.PasswordHash = _contrasenas.GenerarHash(nueva);
            usuario.IntentosFallidos = 0;
            await InvalidarCredencialesAsync(usuario.Id, ahoraUtc, cancellationToken);
            // ExecuteUpdate invalida también este registro. No se vuelve a modificar su copia seguida.
            RegistrarAuditoria(usuario.Id, "RestablecerContrasena", "Exito", ahoraUtc);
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

    private void PrepararOperacion()
    {
        if (_contexto.Database.CurrentTransaction != null || _contexto.ChangeTracker.HasChanges())
        {
            throw new InvalidOperationException("La contraseña debe gestionarse sin otra transacción o cambios pendientes.");
        }

        _contexto.ChangeTracker.Clear();
    }

    private Task<Usuario?> BloquearUsuarioAsync(int usuarioId, CancellationToken cancellationToken)
    {
        return _contexto.Usuarios
            .FromSqlInterpolated($"SELECT * FROM dbo.Usuarios WITH (UPDLOCK, HOLDLOCK) WHERE Id={usuarioId}")
            .SingleOrDefaultAsync(cancellationToken);
    }

    private Task<bool> PermiteAccesoAsync(int usuarioId, CancellationToken cancellationToken)
    {
        return _contexto.Usuarios.AsNoTracking()
            .AnyAsync(usuario => usuario.Id == usuarioId && usuario.EstadoUsuario.PermiteAcceso
                && (usuario.ClienteId == null || usuario.Cliente!.EstadoUsuario.PermiteAcceso), cancellationToken);
    }

    private async Task InvalidarCredencialesAsync(int usuarioId, DateTime ahoraUtc, CancellationToken cancellationToken)
    {
        await _contexto.RefreshTokens
            .Where(registro => registro.UsuarioId == usuarioId && registro.FechaRevocacion == null)
            .ExecuteUpdateAsync(actualizacion => actualizacion.SetProperty(registro => registro.FechaRevocacion, ahoraUtc),
                cancellationToken);
        await InvalidarTokensRecuperacionAsync(usuarioId, ahoraUtc, cancellationToken);

        int tipoCorreoId = await _contexto.TiposCorreo.Where(tipo => tipo.Nombre == TipoRecuperacion)
            .Select(tipo => tipo.Id).SingleOrDefaultAsync(cancellationToken);
        int pendienteId = await ObtenerEstadoCorreoAsync("Pendiente", cancellationToken);
        int fallidoId = await ObtenerEstadoCorreoAsync("Fallido", cancellationToken);
        if (tipoCorreoId != 0 && pendienteId != 0 && fallidoId != 0)
        {
            await CancelarCorreosPendientesAsync(usuarioId, tipoCorreoId, pendienteId, fallidoId, cancellationToken);
        }
    }

    private async Task InvalidarTokensRecuperacionAsync(int usuarioId, DateTime ahoraUtc, CancellationToken cancellationToken)
    {
        await _contexto.TokensUsuario
            .Where(registro => registro.UsuarioId == usuarioId && registro.Tipo == TipoRecuperacion && registro.FechaUso == null)
            .ExecuteUpdateAsync(actualizacion => actualizacion.SetProperty(registro => registro.FechaUso, ahoraUtc), cancellationToken);
    }

    private Task<int> ObtenerEstadoCorreoAsync(string nombre, CancellationToken cancellationToken)
    {
        return _contexto.EstadosCorreo.Where(estado => estado.Nombre == nombre)
            .Select(estado => estado.Id).SingleOrDefaultAsync(cancellationToken);
    }

    private async Task CancelarCorreosPendientesAsync(
        int usuarioId, int tipoCorreoId, int pendienteId, int fallidoId, CancellationToken cancellationToken)
    {
        await _contexto.Correos
            .Where(correo => correo.UsuarioId == usuarioId && correo.TipoCorreoId == tipoCorreoId
                && correo.Direccion == "Enviado" && correo.EstadoCorreoId == pendienteId)
            .ExecuteUpdateAsync(actualizacion => actualizacion
                .SetProperty(correo => correo.EstadoCorreoId, fallidoId)
                .SetProperty(correo => correo.Cuerpo, "El enlace de recuperación anterior fue invalidado.")
                .SetProperty(correo => correo.MensajeError, "Solicitud de recuperación invalidada."), cancellationToken);
    }

    private void RegistrarAuditoria(int usuarioId, string accion, string resultado, DateTime ahoraUtc)
    {
        _contexto.Auditoria.Add(new Auditoria
        {
            UsuarioId = usuarioId,
            EntidadId = usuarioId,
            Entidad = "Usuario",
            Accion = accion,
            Resultado = resultado,
            FechaUtc = ahoraUtc
        });
    }

    private static string ValidarContrasena(string? nueva)
    {
        if (string.IsNullOrEmpty(nueva) || nueva.Length < 12 || nueva.Length > 128)
        {
            return "La nueva contraseña debe tener entre 12 y 128 caracteres.";
        }

        return string.Empty;
    }

    private static Respuesta<bool> Confirmar()
    {
        return new Respuesta<bool>
        {
            Data = true
        };
    }

    private static Respuesta<bool> Rechazar(string mensaje, int estado)
    {
        return new Respuesta<bool>
        {
            Success = false,
            EstadoHttp = estado,
            Error = mensaje
        };
    }

    private static Respuesta<bool> TokenInvalido()
    {
        return Rechazar("El enlace de recuperación no es válido o ya venció.", 400);
    }
}
