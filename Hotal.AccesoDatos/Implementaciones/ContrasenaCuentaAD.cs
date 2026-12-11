using Hotel.AccesoDatos.Contexto;
using Hotel.Dominio.Entidades;
using Hotel.Dominio.InterfacesAD;
using Hotel.Utilitarios;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using System.Net.Mail;
using System.Security.Cryptography;
using System.Text;

namespace Hotel.AccesoDatos.Implementaciones;

public class ContrasenaCuentaAD : IContrasenaCuentaAD
{
    private const string TipoRecuperacion = "RecuperarContrasena";
    // con 6 dígitos hay que cortar los intentos; después de esto se pide otro código
    private const int MaximoIntentos = 5;
    private readonly HotelContext _contexto;
    private readonly IContrasenaAD _contrasenas;
    private readonly ITokenAD _tokens;
    private readonly IProteccionCorreoAD _proteccion;
    private readonly IEnvioCorreoAD _envio;
    private readonly string _remitente;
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
        _minutosVigencia = 15;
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

        bool remitenteValido = _remitente.Length <= 150
            && MailAddress.TryCreate(_remitente, out var remitente)
            && string.Equals(remitente.Address, _remitente, StringComparison.OrdinalIgnoreCase);
        bool habilitada = bool.TryParse(configuracion["Recuperacion:Habilitada"], out bool valor) && valor;
        _recuperacionConfigurada = habilitada && remitenteValido && _minutosVigencia > 0;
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
            return Rechazar("Indique un nombre de usuario o correo válido.", 400);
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

            // la base guarda la fecha sin fracciones; se recorta para poder rearmar el hash al verificar
            DateTime creacion = SinFraccion(ahoraUtc);
            string codigo = RandomNumberGenerator.GetInt32(0, 1_000_000).ToString("D6");
            int minutosVigencia = await ParametrosCorreoAD.MinutosRecuperacionAsync(_contexto, _minutosVigencia, cancellationToken);
            string nombreHotel = await ParametrosCorreoAD.NombreHotelAsync(_contexto, cancellationToken);
            string cuerpo = $"Recibimos una solicitud para restablecer la contraseña de su cuenta en {nombreHotel}.\n\n"
                + "Su código de verificación es: " + codigo
                + $"\n\nEscríbalo en la pantalla de recuperación. Vence en {minutosVigencia} minutos y solo puede usarse una vez."
                + "\nSi usted no hizo esta solicitud, puede ignorar este mensaje; su contraseña no cambiará.";

            _contexto.TokensUsuario.Add(new TokenUsuario
            {
                UsuarioId = usuario.Id,
                Tipo = TipoRecuperacion,
                TokenHash = HashCodigo(usuario.Id, creacion, codigo),
                FechaCreacion = creacion,
                FechaExpiracion = creacion.AddMinutes(minutosVigencia)
            });
            _contexto.Correos.Add(new Correo
            {
                Direccion = "Enviado",
                TipoCorreoId = tipoCorreoId,
                EstadoCorreoId = pendienteId,
                Remitente = _remitente,
                Destinatario = usuario.Email,
                Asunto = "Código para restablecer su contraseña",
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
        string identificador,
        string codigo,
        string nueva,
        CancellationToken cancellationToken = default)
    {
        string error = ValidarContrasena(nueva);
        if (error.Length > 0)
        {
            return Rechazar(error, 400);
        }

        if (string.IsNullOrWhiteSpace(identificador) || identificador.Trim().Length > 150
            || codigo is not { Length: 6 } || !codigo.All(char.IsAsciiDigit))
        {
            return CodigoInvalido();
        }

        PrepararOperacion();
        string busqueda = identificador.Trim();
        var coincidencias = await _contexto.Usuarios.AsNoTracking()
            .Where(usuario => usuario.NombreUsuario == busqueda || usuario.Email == busqueda)
            .Select(usuario => usuario.Id)
            .Take(2)
            .ToListAsync(cancellationToken);
        if (coincidencias.Count != 1)
        {
            return CodigoInvalido();
        }

        try
        {
            await using var transaccion = await _contexto.Database.BeginTransactionAsync(cancellationToken);
            var usuario = await BloquearUsuarioAsync(coincidencias[0], cancellationToken);
            DateTime ahoraUtc = DateTime.UtcNow;
            var registro = usuario == null ? null : await _contexto.TokensUsuario
                .Where(valor => valor.UsuarioId == usuario.Id && valor.Tipo == TipoRecuperacion
                    && valor.FechaUso == null && valor.FechaExpiracion > ahoraUtc)
                .OrderByDescending(valor => valor.Id)
                .FirstOrDefaultAsync(cancellationToken);
            if (usuario == null || registro == null || !await PermiteAccesoAsync(usuario.Id, cancellationToken))
            {
                return CodigoInvalido();
            }

            byte[] esperado = Encoding.ASCII.GetBytes(HashCodigo(usuario.Id, registro.FechaCreacion, codigo));
            if (!CryptographicOperations.FixedTimeEquals(esperado, Encoding.ASCII.GetBytes(registro.TokenHash)))
            {
                // los intentos se cuentan en la auditoría, así no hace falta otra columna
                int fallidos = 1 + await _contexto.Auditoria.CountAsync(auditoria => auditoria.UsuarioId == usuario.Id
                    && auditoria.Accion == "RestablecerContrasena" && auditoria.Resultado == "Fallido"
                    && auditoria.FechaUtc >= registro.FechaCreacion, cancellationToken);
                if (fallidos >= MaximoIntentos)
                {
                    registro.FechaUso = ahoraUtc;
                }

                RegistrarAuditoria(usuario.Id, "RestablecerContrasena", "Fallido", ahoraUtc);
                await _contexto.SaveChangesAsync(cancellationToken);
                await transaccion.CommitAsync(cancellationToken);
                return CodigoInvalido();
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

    private static DateTime SinFraccion(DateTime fecha) => new(fecha.Ticks - fecha.Ticks % TimeSpan.TicksPerSecond, fecha.Kind);

    // el usuario y la fecha van en el hash para que dos códigos iguales no choquen en la columna única
    private string HashCodigo(int usuarioId, DateTime creacion, string codigo)
    {
        return _tokens.ObtenerHashRefreshToken($"recuperacion|{usuarioId}|{creacion:yyyyMMddHHmmss}|{codigo}");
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
                .SetProperty(correo => correo.Cuerpo, "El código de recuperación anterior fue invalidado.")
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

    // mismo mensaje exista o no la cuenta, para no revelar cuáles están registradas
    private static Respuesta<bool> CodigoInvalido()
    {
        return Rechazar("El código no es válido o ya venció. Si se equivocó varias veces, solicite uno nuevo.", 400);
    }
}
