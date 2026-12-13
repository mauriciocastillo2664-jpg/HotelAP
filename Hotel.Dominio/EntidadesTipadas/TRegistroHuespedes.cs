using System.Text.Json.Serialization;

namespace Hotel.Dominio.EntidadesTipadas;

public class TRegistroHuespedes
{
    public int ReservacionId { get; set; }
    public byte[] RowVersion { get; set; } = [];
    public int CantidadAdultos { get; set; }
    public int CantidadNinos { get; set; }
    public bool PermiteEditar { get; set; }
    public bool Completo { get; set; }
    public List<THuespedReservacion> Huespedes { get; set; } = [];
}

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public class TGuardarAcompanantes
{
    public byte[] RowVersion { get; set; } = [];
    public List<TAcompanante> Acompanantes { get; set; } = [];
}

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public class TAcompanante
{
    public string NombreCompleto { get; set; } = string.Empty;
    public int? TipoIdentificacionId { get; set; }
    public string? NumeroIdentificacion { get; set; }
    public bool EsMenor { get; set; }
}
