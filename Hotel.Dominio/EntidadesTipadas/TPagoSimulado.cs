using System.Text.Json.Serialization;

namespace Hotel.Dominio.EntidadesTipadas;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public class TPagoSimulado
{
    public int ReservacionId { get; set; }
    public Guid SolicitudId { get; set; }
    public decimal MontoEsperado { get; set; }
}

public class TComprobantePagoSimulado
{
    public int AbonoId { get; set; }
    public int ReservacionId { get; set; }
    public decimal Monto { get; set; }
    public decimal TotalAbonado { get; set; }
    public decimal Saldo { get; set; }
    public int EstadoReservacionId { get; set; }
    public string EstadoAbono { get; set; } = string.Empty;
    public bool Simulado { get; set; } = true;

    [JsonIgnore]
    public bool RecienRegistrado { get; set; }
}
