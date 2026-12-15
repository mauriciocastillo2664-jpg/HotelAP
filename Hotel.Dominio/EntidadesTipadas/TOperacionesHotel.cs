using System.Text.Json.Serialization;
namespace Hotel.Dominio.EntidadesTipadas;

public class TNotificacion
{
    public long Id { get; set; }
    public string Tipo { get; set; } = string.Empty;
    public int EntidadId { get; set; }
    public string Mensaje { get; set; } = string.Empty;
    public DateTime FechaUtc { get; set; }
    public bool Leida { get; set; }
}
public class TCentroNotificaciones
{
    public int TotalNoLeidas { get; set; }
    public List<TNotificacion> Elementos { get; set; } = [];
}
public class TMesaDisponible
{
    public int Id { get; set; }
    public string Nombre { get; set; } = string.Empty;
    public int Capacidad { get; set; }
}
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public class TReservarMesa
{
    public int MesaId { get; set; }
    public Guid SolicitudId { get; set; }
    public DateTimeOffset Inicio { get; set; }
    public int DuracionMinutos { get; set; }
    public int Personas { get; set; }
    public string? Observaciones { get; set; }
}
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public class TReservarMesaPersonal
{
    public int ReservacionId { get; set; }
    public int MesaId { get; set; }
    public Guid SolicitudId { get; set; }
    public DateTimeOffset Inicio { get; set; }
    public int DuracionMinutos { get; set; }
    public int Personas { get; set; }
    public string? Observaciones { get; set; }
}
public class TReservacionActivaMesa
{
    public int ReservacionId { get; set; }
    public string Codigo { get; set; } = string.Empty;
    public string Cliente { get; set; } = string.Empty;
    public string Estado { get; set; } = string.Empty;
    public string? Habitaciones { get; set; }
}
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public class TCambiarReservaMesa
{
    public int Id { get; set; }
    public string Estado { get; set; } = string.Empty;
    public byte[] Version { get; set; } = [];
    public string Motivo { get; set; } = string.Empty;
}
public class TReservaMesa
{
    public int Id { get; set; }
    public int MesaId { get; set; }
    public string Mesa { get; set; } = string.Empty;
    public string Cliente { get; set; } = string.Empty;
    public DateTime Inicio { get; set; }
    public DateTime Fin { get; set; }
    public int Personas { get; set; }
    public string Estado { get; set; } = string.Empty;
    public string? Observaciones { get; set; }
    public byte[] Version { get; set; } = [];
}
public class THabitacionCalendario
{
    public int Id { get; set; }
    public string Numero { get; set; } = string.Empty;
    public string Tipo { get; set; } = string.Empty;
    public bool Bloqueada { get; set; }
}
public class TEventoCalendario
{
    public int ReservacionId { get; set; }
    public int HabitacionId { get; set; }
    public string Codigo { get; set; } = string.Empty;
    public DateOnly Entrada { get; set; }
    public DateOnly Salida { get; set; }
    public string Estado { get; set; } = string.Empty;
}
public class TCalendarioHotel
{
    public int TotalHabitaciones { get; set; }
    public List<THabitacionCalendario> Habitaciones { get; set; } = [];
    public List<TEventoCalendario> Eventos { get; set; } = [];
}
