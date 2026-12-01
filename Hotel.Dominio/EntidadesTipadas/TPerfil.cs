namespace Hotel.Dominio.EntidadesTipadas;

public class TPerfil
{
    public int UsuarioId { get; set; }

    public int? ClienteId { get; set; }

    public string NombreUsuario { get; set; } = string.Empty;

    public int TipoIdentificacionId { get; set; }

    public string NumeroIdentificacion { get; set; } = string.Empty;

    public string Nombres { get; set; } = string.Empty;

    public string Apellidos { get; set; } = string.Empty;

    public string Email { get; set; } = string.Empty;

    public string? Telefono { get; set; }

    public string? Nacionalidad { get; set; }

    public DateOnly? FechaNacimiento { get; set; }

    public string? Preferencias { get; set; }

    public byte[] UsuarioRowVersion { get; set; } = Array.Empty<byte>();

    public byte[]? ClienteRowVersion { get; set; }
}
