using System.Text.Json.Serialization;

namespace Hotel.Dominio.EntidadesTipadas;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public class TPedidoCarrito
{
    public Guid SolicitudId { get; set; }
    public string Modalidad { get; set; } = string.Empty;
    public bool EsperarTodoIncluido { get; set; }

    public bool CargarAHabitacion { get; set; }
    public DateTimeOffset? FechaHoraDeseada { get; set; }
    public string? Instrucciones { get; set; }
    public string? CodigoDescuento { get; set; }
    public List<TPlatilloCarrito> Platillos { get; set; } = [];
}

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public class TPlatilloCarrito
{
    public int PlatilloId { get; set; }
    public int Cantidad { get; set; }
}
