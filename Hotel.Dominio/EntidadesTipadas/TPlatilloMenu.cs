namespace Hotel.Dominio.EntidadesTipadas;

public class TPlatilloMenu
{
    public int Id { get; set; }
    public string Categoria { get; set; } = string.Empty;
    public string Nombre { get; set; } = string.Empty;
    public string? Descripcion { get; set; }
    public decimal Precio { get; set; }
    public int TiempoPreparacion { get; set; }
    public string? ImagenUrl { get; set; }
}
