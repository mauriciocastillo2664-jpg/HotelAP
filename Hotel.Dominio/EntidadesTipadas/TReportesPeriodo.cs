using System.Text.Json;
namespace Hotel.Dominio.EntidadesTipadas;

public class TConsultaReportePeriodo
{
    public string Tipo { get; set; } = "ocupacion";
    public DateOnly Desde { get; set; }
    public DateOnly Hasta { get; set; }
    public int? EstadoHabitacionId { get; set; }
    public int? TipoHabitacionId { get; set; }
    public int? ClienteId { get; set; }
    public int? EstadoReservacionId { get; set; }
    public bool IncluirSimulados { get; set; }
    public int Pagina { get; set; } = 1;
    public int TamanoPagina { get; set; } = 25;
}
public class TElementoFiltroReporte
{
    public int Id { get; set; }
    public string Nombre { get; set; } = string.Empty;
}

public class TFiltrosReportePeriodo
{
    public List<TElementoFiltroReporte> TiposHabitacion { get; set; } = [];
    public List<TElementoFiltroReporte> EstadosHabitacion { get; set; } = [];
    public List<TElementoFiltroReporte> EstadosReservacion { get; set; } = [];
    public List<TElementoFiltroReporte> Clientes { get; set; } = [];
    public int TotalClientes { get; set; }
}

public class TColumnaReportePeriodo
{
    public string Clave { get; set; } = string.Empty;
    public string Titulo { get; set; } = string.Empty;
    public string Tipo { get; set; } = "texto";
}
public class TReportePeriodo
{
    public string Tipo { get; set; } = string.Empty;
    public string Titulo { get; set; } = string.Empty;
    public string Descripcion { get; set; } = string.Empty;
    public DateOnly Desde { get; set; }
    public DateOnly Hasta { get; set; }
    public int Pagina { get; set; }
    public int TamanoPagina { get; set; }
    public int TotalRegistros { get; set; }
    public DateTimeOffset GeneradoUtc { get; set; }
    public bool IncluyeSimulados { get; set; }
    public List<TColumnaReportePeriodo> Columnas { get; set; } = [];
    public List<Dictionary<string, JsonElement>> Filas { get; set; } = [];
}
public class TAlertaOperacion
{
    public string Tipo { get; set; } = string.Empty;
    public int EntidadId { get; set; }
    public string Codigo { get; set; } = string.Empty;
    public string Mensaje { get; set; } = string.Empty;
}
public class TDashboardHotel
{
    public DateOnly Fecha { get; set; }
    public DateTimeOffset ActualizadoUtc { get; set; }
    public int HabitacionesActivas { get; set; }
    public int HabitacionesOcupadas { get; set; }
    public int LlegadasPendientes { get; set; }
    public int SalidasPendientes { get; set; }
    public int PedidosPendientes { get; set; }
    public int PedidosConDemora { get; set; }
    public decimal CobrosRegistradosHoy { get; set; }
    public decimal CobrosSimuladosHoy { get; set; }
    public decimal SaldoPendienteActual { get; set; }
    public int TotalAlertas { get; set; }
    public List<TAlertaOperacion> Alertas { get; set; } = [];
}
