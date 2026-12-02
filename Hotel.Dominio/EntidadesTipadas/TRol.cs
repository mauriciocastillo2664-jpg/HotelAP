namespace Hotel.Dominio.EntidadesTipadas;

public class TRol
{
    public int Id { get; set; }

    public List<TPermiso> Permisos { get; set; } = new();

    public string Nombre { get; set; } = string.Empty;

    public string? Descripcion { get; set; }
}
