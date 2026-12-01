using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace Hotel.Dominio.EntidadesTipadas;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public class TActualizarPerfil
{
    [Required]
    [StringLength(100)]
    public string Nombres { get; set; } = string.Empty;

    [Required]
    [StringLength(100)]
    public string Apellidos { get; set; } = string.Empty;

    [Required]
    [EmailAddress]
    [StringLength(150)]
    public string Email { get; set; } = string.Empty;

    [StringLength(20)]
    public string? Telefono { get; set; }

    [StringLength(50)]
    public string? Nacionalidad { get; set; }

    public DateOnly? FechaNacimiento { get; set; }

    [StringLength(300)]
    public string? Preferencias { get; set; }

    [Required]
    public byte[] UsuarioRowVersion { get; set; } = Array.Empty<byte>();

    public byte[]? ClienteRowVersion { get; set; }
}
