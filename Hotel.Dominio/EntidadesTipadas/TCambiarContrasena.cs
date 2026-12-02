using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace Hotel.Dominio.EntidadesTipadas;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public class TCambiarContrasena
{
    [Required]
    [StringLength(1024)]
    public string ContrasenaActual { get; set; } = string.Empty;

    [Required]
    [StringLength(128, MinimumLength = 12)]
    public string NuevaContrasena { get; set; } = string.Empty;
}
