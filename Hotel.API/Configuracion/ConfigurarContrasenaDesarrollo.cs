using Hotel.AccesoDatos.Contexto;
using Hotel.Dominio.Entidades;
using Hotel.Dominio.InterfacesAD;
using Microsoft.EntityFrameworkCore;
using System.Data;
using System.Text;

namespace Hotel.API.Configuracion;

public static class ConfigurarContrasenaDesarrollo
{
    public static async Task EjecutarAsync(IServiceProvider servicios, string identificador)
    {
        if (Console.IsInputRedirected)
        {
            throw new InvalidOperationException("Ejecutá este comando desde una terminal interactiva.");
        }

        await using var scope = servicios.CreateAsyncScope();
        var contexto = scope.ServiceProvider.GetRequiredService<HotelContext>();
        var contrasenas = scope.ServiceProvider.GetRequiredService<IContrasenaAD>();
        Console.WriteLine("Configurar contraseña de una cuenta local de desarrollo.");
        Console.Write("Nueva contraseña (12 a 128 caracteres): ");
        string contrasena = LeerContrasena();
        Console.Write("Repetí la contraseña: ");
        string confirmacion = LeerContrasena();

        if (contrasena.Length < 12 || contrasena.Length > 128 || contrasena != confirmacion)
        {
            throw new InvalidOperationException("Las contraseñas deben coincidir y tener entre 12 y 128 caracteres.");
        }

        string hash = contrasenas.GenerarHash(contrasena);
        await using var transaccion = await contexto.Database.BeginTransactionAsync(IsolationLevel.Serializable);
        var usuarios = await contexto.Usuarios
            .FromSqlInterpolated($"SELECT * FROM dbo.Usuarios WITH (UPDLOCK, HOLDLOCK) WHERE NombreUsuario={identificador} OR Email={identificador}")
            .Take(2)
            .ToListAsync();

        if (usuarios.Count != 1)
        {
            throw new InvalidOperationException("El nombre o correo debe identificar una única cuenta existente.");
        }

        var usuario = usuarios[0];
        usuario.PasswordHash = hash;
        usuario.IntentosFallidos = 0;
        DateTime ahoraUtc = DateTime.UtcNow;
        var sesiones = await contexto.RefreshTokens
            .Where(sesion => sesion.UsuarioId == usuario.Id && sesion.FechaRevocacion == null)
            .ToListAsync();

        foreach (var sesion in sesiones)
        {
            sesion.FechaRevocacion = ahoraUtc;
        }

        await contexto.Auditoria.AddAsync(new Auditoria
        {
            UsuarioId = usuario.Id,
            Accion = "ConfigurarContrasenaDesarrollo",
            Entidad = "Usuario",
            EntidadId = usuario.Id,
            Resultado = "Exito",
            FechaUtc = ahoraUtc
        });
        await contexto.SaveChangesAsync();
        await transaccion.CommitAsync();
        Console.WriteLine("Contraseña configurada y refresh tokens anteriores revocados.");
    }

    private static string LeerContrasena()
    {
        var texto = new StringBuilder();
        while (true)
        {
            var tecla = Console.ReadKey(intercept: true);
            if (tecla.Key == ConsoleKey.Enter)
            {
                Console.WriteLine();
                return texto.ToString();
            }

            if (tecla.Key == ConsoleKey.Escape)
            {
                throw new OperationCanceledException("Se canceló la configuración de contraseña.");
            }

            if (tecla.Key == ConsoleKey.Backspace && texto.Length > 0)
            {
                texto.Length--;
            }
            else if (!char.IsControl(tecla.KeyChar))
            {
                if (texto.Length >= 128)
                {
                    throw new InvalidOperationException("La contraseña admite hasta 128 caracteres.");
                }

                texto.Append(tecla.KeyChar);
            }
        }
    }
}
