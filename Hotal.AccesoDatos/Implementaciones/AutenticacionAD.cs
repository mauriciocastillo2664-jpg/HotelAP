using Hotel.AccesoDatos.Contexto;
using Hotel.Dominio.Entidades;
using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfacesAD;
using Hotel.Utilitarios;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;

namespace Hotel.AccesoDatos.Implementaciones;

public class AutenticacionAD : IAutenticacionAD
{
    private readonly HotelContext _contexto;
    private readonly IContrasenaAD _contrasenas;
    private readonly ITokenAD _tokens;
    private readonly int _maxIntentosFallidos;

    public AutenticacionAD(
        HotelContext contexto,
        IContrasenaAD contrasenas,
        ITokenAD tokens,
        IConfiguration configuracion)
    {
        _contexto = contexto;
        _contrasenas = contrasenas;
        _tokens = tokens;
        _maxIntentosFallidos = 5;

        if (int.TryParse(configuracion["Autenticacion:MaxIntentosFallidos"], out int maxIntentos)
            && maxIntentos >= 1 && maxIntentos <= 20)
        {
            _maxIntentosFallidos = maxIntentos;
        }
    }

    public async Task<Respuesta<TSesionAutenticada>> IniciarSesionAsync(
        string identificador,
        string contrasena,
        CancellationToken cancellationToken = default)
    {
        if (!_tokens.EstaConfigurado)
        {
            return ConfiguracionPendiente<TSesionAutenticada>();
        }

        PrepararOperacion();
        string busqueda = identificador.Trim();
        var coincidencias = await _contexto.Usuarios.AsNoTracking()
            .Where(usuario => usuario.Email == busqueda || usuario.NombreUsuario == busqueda)
            .Select(usuario => usuario.Id)
            .Take(2)
            .ToListAsync(cancellationToken);

        if (coincidencias.Count != 1)
        {
            // Verificar también un hash ficticio mantiene el coste de usuarios desconocidos.
            _contrasenas.Verificar(string.Empty, contrasena);
            RegistrarAuditoria(null, "Login", "Fallido", DateTime.UtcNow);
            await _contexto.SaveChangesAsync(cancellationToken);
            return CredencialesInvalidas();
        }

        try
        {
            await using var transaccion = await _contexto.Database.BeginTransactionAsync(cancellationToken);
            var usuario = await BloquearUsuarioAsync(coincidencias[0], cancellationToken);
            if (usuario == null)
            {
                _contrasenas.Verificar(string.Empty, contrasena);
                return CredencialesInvalidas();
            }

            bool contrasenaValida = _contrasenas.Verificar(usuario.PasswordHash, contrasena);
            bool permiteAcceso = await _contexto.EstadosUsuario.AsNoTracking()
                .AnyAsync(estado => estado.Id == usuario.EstadoUsuarioId && estado.PermiteAcceso,
                    cancellationToken);
            DateTime ahora = DateTime.UtcNow;

            if (!contrasenaValida || !permiteAcceso)
            {
                if (!contrasenaValida && permiteAcceso)
                {
                    usuario.IntentosFallidos = Math.Min(usuario.IntentosFallidos, int.MaxValue - 1) + 1;
                    if (usuario.IntentosFallidos >= _maxIntentosFallidos)
                    {
                        int? estadoBloqueadoId = await _contexto.EstadosUsuario.AsNoTracking()
                            .Where(estado => estado.Nombre == "Bloqueado" && !estado.PermiteAcceso)
                            .Select(estado => (int?)estado.Id)
                            .SingleOrDefaultAsync(cancellationToken);
                        if (estadoBloqueadoId.HasValue)
                        {
                            usuario.EstadoUsuarioId = estadoBloqueadoId.Value;
                            await RevocarSesionesAsync(usuario.Id, ahora, cancellationToken);
                        }
                    }
                }

                RegistrarAuditoria(usuario.Id, "Login", "Fallido", ahora);
                await _contexto.SaveChangesAsync(cancellationToken);
                await transaccion.CommitAsync(cancellationToken);
                return CredencialesInvalidas();
            }

            usuario.IntentosFallidos = 0;
            usuario.UltimoAcceso = ahora;
            TIdentidadAutenticada identidad = await ObtenerIdentidadAsync(usuario, cancellationToken);
            string tokenPlano = _tokens.CrearRefreshToken();
            var refresh = CrearRegistroRefresh(usuario.Id, tokenPlano, ahora);
            _contexto.RefreshTokens.Add(refresh);
            RegistrarAuditoria(usuario.Id, "Login", "Exito", ahora);
            var sesion = CrearSesion(identidad, refresh, tokenPlano, ahora);

            await _contexto.SaveChangesAsync(cancellationToken);
            await transaccion.CommitAsync(cancellationToken);
            return new Respuesta<TSesionAutenticada>
            {
                Data = sesion
            };
        }
        catch
        {
            _contexto.ChangeTracker.Clear();
            throw;
        }
    }

    public async Task<Respuesta<TSesionAutenticada>> RenovarAsync(
        string refreshToken,
        CancellationToken cancellationToken = default)
    {
        if (!_tokens.EstaConfigurado)
        {
            return ConfiguracionPendiente<TSesionAutenticada>();
        }

        PrepararOperacion();
        string hash = _tokens.ObtenerHashRefreshToken(refreshToken);
        int? usuarioId = await BuscarUsuarioDelRefreshAsync(hash, cancellationToken);
        if (!usuarioId.HasValue)
        {
            return SesionInvalida<TSesionAutenticada>();
        }

        try
        {
            await using var transaccion = await _contexto.Database.BeginTransactionAsync(cancellationToken);
            var usuario = await BloquearUsuarioAsync(usuarioId.Value, cancellationToken);
            var anterior = await _contexto.RefreshTokens
                .SingleOrDefaultAsync(token => token.TokenHash == hash, cancellationToken);
            if (usuario == null || anterior == null)
            {
                return SesionInvalida<TSesionAutenticada>();
            }

            DateTime ahora = DateTime.UtcNow;
            bool permiteAcceso = await _contexto.EstadosUsuario.AsNoTracking()
                .AnyAsync(estado => estado.Id == usuario.EstadoUsuarioId && estado.PermiteAcceso,
                    cancellationToken);
            if (!permiteAcceso)
            {
                await RevocarSesionesAsync(usuario.Id, ahora, cancellationToken);
                RegistrarAuditoria(usuario.Id, "RefreshDenegado", "Denegado", ahora);
                await _contexto.SaveChangesAsync(cancellationToken);
                await transaccion.CommitAsync(cancellationToken);
                return SesionInvalida<TSesionAutenticada>();
            }

            if (anterior.FechaRevocacion.HasValue)
            {
                if (anterior.TokenReemplazoId.HasValue)
                {
                    // La tabla no tiene familia de sesión. Reutilizar uno rotado revoca todas.
                    await RevocarSesionesAsync(usuario.Id, ahora, cancellationToken);
                    RegistrarAuditoria(usuario.Id, "RefreshReutilizado", "Denegado", ahora);
                    await _contexto.SaveChangesAsync(cancellationToken);
                    await transaccion.CommitAsync(cancellationToken);
                }

                return SesionInvalida<TSesionAutenticada>();
            }

            if (anterior.FechaExpiracion <= ahora)
            {
                anterior.FechaRevocacion = ahora;
                RegistrarAuditoria(usuario.Id, "RefreshExpirado", "Denegado", ahora);
                await _contexto.SaveChangesAsync(cancellationToken);
                await transaccion.CommitAsync(cancellationToken);
                return SesionInvalida<TSesionAutenticada>();
            }

            TIdentidadAutenticada identidad = await ObtenerIdentidadAsync(usuario, cancellationToken);
            string tokenPlano = _tokens.CrearRefreshToken();
            var siguiente = CrearRegistroRefresh(usuario.Id, tokenPlano, ahora);
            anterior.FechaRevocacion = ahora;
            _contexto.RefreshTokens.Add(siguiente);

            // Primero obtener el ID de la nueva sesión, dentro de la misma transacción.
            await _contexto.SaveChangesAsync(cancellationToken);
            anterior.TokenReemplazoId = siguiente.Id;
            RegistrarAuditoria(usuario.Id, "Refresh", "Exito", ahora);
            var sesion = CrearSesion(identidad, siguiente, tokenPlano, ahora);
            await _contexto.SaveChangesAsync(cancellationToken);
            await transaccion.CommitAsync(cancellationToken);

            return new Respuesta<TSesionAutenticada>
            {
                Data = sesion
            };
        }
        catch
        {
            _contexto.ChangeTracker.Clear();
            throw;
        }
    }

    public async Task<Respuesta<bool>> CerrarSesionAsync(
        string refreshToken,
        CancellationToken cancellationToken = default)
    {
        PrepararOperacion();
        string hash = _tokens.ObtenerHashRefreshToken(refreshToken);
        int? usuarioId = await BuscarUsuarioDelRefreshAsync(hash, cancellationToken);
        if (!usuarioId.HasValue)
        {
            return SesionInvalida<bool>();
        }

        try
        {
            await using var transaccion = await _contexto.Database.BeginTransactionAsync(cancellationToken);
            var usuario = await BloquearUsuarioAsync(usuarioId.Value, cancellationToken);
            var token = await _contexto.RefreshTokens
                .SingleOrDefaultAsync(registro => registro.TokenHash == hash, cancellationToken);
            if (usuario == null || token == null)
            {
                return SesionInvalida<bool>();
            }

            if (!token.FechaRevocacion.HasValue)
            {
                DateTime ahora = DateTime.UtcNow;
                token.FechaRevocacion = ahora;
                RegistrarAuditoria(usuario.Id, "Logout", "Exito", ahora);
                await _contexto.SaveChangesAsync(cancellationToken);
            }

            await transaccion.CommitAsync(cancellationToken);
            return new Respuesta<bool>
            {
                Data = true
            };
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
            throw new InvalidOperationException(
                "La autenticación debe ejecutarse sin otra transacción o cambios pendientes.");
        }

        // El bloqueo SQL debe leer el estado actual, incluso al reutilizar este servicio en pruebas.
        _contexto.ChangeTracker.Clear();
    }

    private Task<Usuario?> BloquearUsuarioAsync(int usuarioId, CancellationToken cancellationToken)
    {
        // Todos los flujos bloquean primero Usuario y luego RefreshToken, en el mismo orden.
        return _contexto.Usuarios
            .FromSqlInterpolated($"SELECT * FROM dbo.Usuarios WITH (UPDLOCK, HOLDLOCK) WHERE Id = {usuarioId}")
            .SingleOrDefaultAsync(cancellationToken);
    }

    private Task<int?> BuscarUsuarioDelRefreshAsync(string hash, CancellationToken cancellationToken)
    {
        return _contexto.RefreshTokens.AsNoTracking()
            .Where(token => token.TokenHash == hash)
            .Select(token => (int?)token.UsuarioId)
            .SingleOrDefaultAsync(cancellationToken);
    }

    private async Task RevocarSesionesAsync(int usuarioId, DateTime ahora, CancellationToken cancellationToken)
    {
        await _contexto.RefreshTokens
            .Where(token => token.UsuarioId == usuarioId && token.FechaRevocacion == null)
            .ExecuteUpdateAsync(actualizacion => actualizacion
                .SetProperty(token => token.FechaRevocacion, ahora), cancellationToken);
    }

    private RefreshToken CrearRegistroRefresh(int usuarioId, string tokenPlano, DateTime ahora)
    {
        return new RefreshToken
        {
            UsuarioId = usuarioId,
            TokenHash = _tokens.ObtenerHashRefreshToken(tokenPlano),
            FechaCreacion = ahora,
            FechaExpiracion = ahora.AddDays(_tokens.DiasRefreshToken)
        };
    }

    private async Task<TIdentidadAutenticada> ObtenerIdentidadAsync(
        Usuario usuario,
        CancellationToken cancellationToken)
    {
        var roles = await _contexto.Usuarios
            .Where(registro => registro.Id == usuario.Id)
            .SelectMany(registro => registro.Rols)
            .Select(rol => rol.Nombre)
            .Distinct()
            .OrderBy(nombre => nombre)
            .ToListAsync(cancellationToken);
        var permisos = await _contexto.Usuarios
            .Where(registro => registro.Id == usuario.Id)
            .SelectMany(registro => registro.Rols)
            .SelectMany(rol => rol.Permisos)
            .Select(permiso => permiso.Codigo)
            .Distinct()
            .OrderBy(codigo => codigo)
            .ToListAsync(cancellationToken);

        return new TIdentidadAutenticada
        {
            Id = usuario.Id,
            NombreUsuario = usuario.NombreUsuario,
            Email = usuario.Email,
            Nombres = usuario.Nombres,
            Apellidos = usuario.Apellidos,
            ClienteId = usuario.ClienteId,
            Roles = roles,
            Permisos = permisos
        };
    }

    private TSesionAutenticada CrearSesion(
        TIdentidadAutenticada identidad,
        RefreshToken registro,
        string tokenPlano,
        DateTime ahora)
    {
        TAccessToken access = _tokens.Emitir(identidad, ahora);
        return new TSesionAutenticada
        {
            AccessToken = access.Token,
            AccessTokenExpiraUtc = access.ExpiraUtc,
            RefreshToken = tokenPlano,
            RefreshTokenExpiraUtc = registro.FechaExpiracion,
            Usuario = identidad
        };
    }

    private void RegistrarAuditoria(int? usuarioId, string accion, string resultado, DateTime ahora)
    {
        _contexto.Auditoria.Add(new Auditoria
        {
            UsuarioId = usuarioId,
            Accion = accion,
            Entidad = "Usuario",
            EntidadId = usuarioId,
            Resultado = resultado,
            FechaUtc = ahora
        });
    }

    private static Respuesta<TSesionAutenticada> CredencialesInvalidas()
    {
        return new Respuesta<TSesionAutenticada>
        {
            Success = false,
            EstadoHttp = 401,
            Error = "No fue posible iniciar sesión con las credenciales proporcionadas."
        };
    }

    private static Respuesta<T> SesionInvalida<T>()
    {
        return new Respuesta<T>
        {
            Success = false,
            EstadoHttp = 401,
            Error = "La sesión ya no es válida. Iniciá sesión nuevamente."
        };
    }

    private static Respuesta<T> ConfiguracionPendiente<T>()
    {
        return new Respuesta<T>
        {
            Success = false,
            EstadoHttp = 503,
            Error = "El servicio de autenticación requiere configuración del servidor."
        };
    }
}
