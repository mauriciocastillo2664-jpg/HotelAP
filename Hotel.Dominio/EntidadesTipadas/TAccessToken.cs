namespace Hotel.Dominio.EntidadesTipadas;

public class TAccessToken
{
    public string Token { get; set; } = string.Empty;

    public DateTime ExpiraUtc { get; set; }
}
