using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace Hotel.Dominio.EntidadesTipadas;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public class TSolicitarRecuperacion
{
    [Required]
    [StringLength(150)]
    public string Identificador { get; set; } = string.Empty;
}
