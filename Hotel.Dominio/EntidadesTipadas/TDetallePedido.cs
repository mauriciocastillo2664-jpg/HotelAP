namespace Hotel.Dominio.EntidadesTipadas;

public class TDetallePedido
{
    public int Id { get; set; }

    public int PedidoId { get; set; }

    public int PlatilloId { get; set; }

    public string NombrePlatillo { get; set; } = string.Empty;

    public int Cantidad { get; set; }

    public decimal PrecioUnitario { get; set; }

    public decimal? Subtotal { get; set; }

}
