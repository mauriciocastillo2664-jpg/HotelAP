using System.ComponentModel.DataAnnotations;

namespace Hotel.Dominio.EntidadesTipadas;

public class TLogin
{
    [Required]
    [StringLength(150)]
    public string Identificador { get; set; } = string.Empty;

    [Required]
    [StringLength(1024)]
    public string Contrasena { get; set; } = string.Empty;
}