using Hotel.Dominio.InterfacesAD;
using MailKit.Net.Smtp;
using MailKit.Security;
using Microsoft.Extensions.Configuration;
using MimeKit;
using System.Net;

namespace Hotel.AccesoDatos.Implementaciones;

public class CorreoSmtpAD : IEnvioCorreoAD
{
    private readonly string _host;
    private readonly int _puerto;
    private readonly string _usuario;
    private readonly string _contrasena;
    private readonly string _remitente;
    private readonly string _nombreRemitente;
    private readonly SecureSocketOptions _seguridad;

    public CorreoSmtpAD(IConfiguration configuracion)
    {
        _host = configuracion["Correo:Host"]?.Trim() ?? string.Empty;
        _usuario = configuracion["Correo:Usuario"] ?? string.Empty;
        _contrasena = configuracion["Correo:Contrasena"] ?? string.Empty;
        _remitente = configuracion["Correo:Remitente"]?.Trim() ?? string.Empty;
        _nombreRemitente = configuracion["Correo:NombreRemitente"]?.Trim() ?? "Hotel Palmera Dorada";
        string seguridad = configuracion["Correo:Seguridad"] ?? "StartTls";
        bool habilitado = bool.TryParse(configuracion["Correo:Habilitado"], out bool activo) && activo;
        bool permiteLocalSinTls = bool.TryParse(configuracion["Correo:PermitirSmtpLocalSinTls"], out bool permite) && permite;
        bool esLocal = string.Equals(_host, "localhost", StringComparison.OrdinalIgnoreCase)
            || (IPAddress.TryParse(_host, out var direccion) && IPAddress.IsLoopback(direccion));

        bool seguridadValida = true;
        if (seguridad.Equals("StartTls", StringComparison.OrdinalIgnoreCase))
        {
            _seguridad = SecureSocketOptions.StartTls;
        }
        else if (seguridad.Equals("SslOnConnect", StringComparison.OrdinalIgnoreCase))
        {
            _seguridad = SecureSocketOptions.SslOnConnect;
        }
        else if (seguridad.Equals("None", StringComparison.OrdinalIgnoreCase) && esLocal && permiteLocalSinTls)
        {
            _seguridad = SecureSocketOptions.None;
        }
        else
        {
            seguridadValida = false;
        }

        _puerto = int.TryParse(configuracion["Correo:Puerto"], out int puerto)
            ? puerto
            : _seguridad == SecureSocketOptions.SslOnConnect ? 465 : 587;
        bool credencialesValidas = !string.IsNullOrWhiteSpace(_usuario) && !string.IsNullOrEmpty(_contrasena);
        bool anonimoLocal = esLocal && string.IsNullOrEmpty(_usuario) && string.IsNullOrEmpty(_contrasena);
        bool remitenteValido = MailboxAddress.TryParse(_remitente, out var remitente)
            && string.Equals(remitente.Address, _remitente, StringComparison.OrdinalIgnoreCase);

        EstaConfigurado = habilitado && seguridadValida && !string.IsNullOrWhiteSpace(_host)
            && _puerto is >= 1 and <= 65535 && remitenteValido
            && (credencialesValidas || anonimoLocal)
            && !_nombreRemitente.Contains('\r') && !_nombreRemitente.Contains('\n');
    }

    public bool EstaConfigurado { get; }

    public async Task EnviarAsync(
        string destinatario,
        string asunto,
        string cuerpo,
        CancellationToken cancellationToken = default)
    {
        if (!EstaConfigurado)
        {
            throw new InvalidOperationException("El transporte de correo requiere configuración válida.");
        }

        if (!MailboxAddress.TryParse(destinatario, out var destino)
            || string.IsNullOrWhiteSpace(asunto) || asunto.Length > 200
            || asunto.Contains('\r') || asunto.Contains('\n'))
        {
            throw new ArgumentException("El destinatario o el asunto no son válidos.");
        }

        using var tiempo = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        tiempo.CancelAfter(TimeSpan.FromSeconds(20));
        var mensaje = new MimeMessage();
        mensaje.From.Add(new MailboxAddress(_nombreRemitente, _remitente));
        mensaje.To.Add(destino);
        mensaje.Subject = asunto;
        mensaje.Body = new TextPart("plain")
        {
            Text = cuerpo
        };

        using var cliente = new SmtpClient
        {
            Timeout = 20000
        };
        await cliente.ConnectAsync(_host, _puerto, _seguridad, tiempo.Token);
        if (!string.IsNullOrEmpty(_usuario))
        {
            await cliente.AuthenticateAsync(_usuario, _contrasena, tiempo.Token);
        }

        await cliente.SendAsync(mensaje, tiempo.Token);
        try
        {
            await cliente.DisconnectAsync(quit: true, tiempo.Token);
        }
        catch (IOException)
        {
            // El servidor ya aceptó el mensaje. Un error al cerrar no debe volver a enviarlo.
        }
        catch (SmtpProtocolException)
        {
            // El resultado de SendAsync confirma la aceptación del mensaje antes de QUIT.
        }
        catch (SmtpCommandException)
        {
            // El rechazo de QUIT no cambia la aceptación previa del mensaje.
        }
    }
}
