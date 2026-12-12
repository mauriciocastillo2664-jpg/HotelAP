using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace Hotel.Dominio.EntidadesTipadas;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public class TRestablecerContrasena
{
    // el mismo usuario o correo con el que se pidió el código
    [Required]
    [StringLength(150)]
    public string Identificador { get; set; } = string.Empty;

    [Required]
    [RegularExpression("^[0-9]{6}$")]
    public string Codigo { get; set; } = string.Empty;

    [Required]
    [StringLength(128, MinimumLength = 12)]
    public string NuevaContrasena { get; set; } = string.Empty;
}
