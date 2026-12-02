namespace Hotel.Dominio.InterfacesAD;

public interface IEnvioCorreoAD
{
    bool EstaConfigurado { get; }

    Task EnviarAsync(
        string destinatario,
        string asunto,
        string cuerpo,
        CancellationToken cancellationToken = default);
}
