using System.ComponentModel.DataAnnotations;

namespace Hotel.Dominio.EntidadesTipadas;

public class TRefreshTokenSolicitud
{
    [Required]
    [StringLength(512, MinimumLength = 43)]
    public string RefreshToken { get; set; } = string.Empty;
}