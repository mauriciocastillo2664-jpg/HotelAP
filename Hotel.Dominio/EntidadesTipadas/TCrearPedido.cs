using System.Text.Json.Serialization;

namespace Hotel.Dominio.EntidadesTipadas;

public class TCrearPedido
{
    public int ClienteId { get; set; }

    public string Modalidad { get; set; } = string.Empty;

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)]
    public bool EsperarTodoIncluido { get; set; }

    public bool CargarAHabitacion { get; set; }

    public DateTime? FechaHoraDeseada { get; set; }

    public string? Instrucciones { get; set; }

    public string? CodigoDescuento { get; set; }

}
