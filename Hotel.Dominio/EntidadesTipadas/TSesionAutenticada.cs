namespace Hotel.Dominio.EntidadesTipadas;

public class TSesionAutenticada
{
    public string AccessToken { get; set; } = string.Empty;

    public DateTime AccessTokenExpiraUtc { get; set; }

    public string RefreshToken { get; set; } = string.Empty;

    public DateTime RefreshTokenExpiraUtc { get; set; }

    public TIdentidadAutenticada Usuario { get; set; } = null!;
}
