namespace Hotel.Dominio.EntidadesTipadas;

public class TCambioCantidadPedido
{
    public int PedidoId { get; set; }
    public int PlatilloId { get; set; }
    public int CantidadAnterior { get; set; }
    public int Cantidad { get; set; }
}
