using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace Hotel.Dominio.EntidadesTipadas;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public class TRestablecerContrasena
{
    [Required]
    [StringLength(512, MinimumLength = 43)]
    [RegularExpression("^[A-Za-z0-9_-]+$")]
    public string Token { get; set; } = string.Empty;

    [Required]
    [StringLength(128, MinimumLength = 12)]
    public string NuevaContrasena { get; set; } = string.Empty;
}
