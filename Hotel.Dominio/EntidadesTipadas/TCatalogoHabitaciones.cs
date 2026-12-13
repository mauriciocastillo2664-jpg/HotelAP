namespace Hotel.Dominio.EntidadesTipadas;

public class TConsultaCatalogoHabitaciones
{
    public DateOnly FechaInicio { get; set; }
    public DateOnly FechaFin { get; set; }
    public int CantidadAdultos { get; set; } = 1;
    public int CantidadNinos { get; set; }
    public int? TipoHabitacionId { get; set; }
    public int? HabitacionId { get; set; }
    public decimal? PrecioMinimo { get; set; }
    public decimal? PrecioMaximo { get; set; }
    public List<int> AmenidadIds { get; set; } = [];
    public string Orden { get; set; } = "tarifa-asc";
    public int Pagina { get; set; } = 1;
    public int TamanoPagina { get; set; } = 6;
}

public class TOpcionCatalogoHabitacion
{
    public int Id { get; set; }
    public string Nombre { get; set; } = string.Empty;
}

public class TFiltrosCatalogoHabitaciones
{
    public List<TOpcionCatalogoHabitacion> Tipos { get; set; } = [];
    public List<TOpcionCatalogoHabitacion> Amenidades { get; set; } = [];
    public int MaximoNoches { get; set; }
    public decimal TodoIncluidoAdultoPorNoche { get; set; }
    public decimal TodoIncluidoNinoPorNoche { get; set; }
}

public class THabitacionCatalogo
{
    public int Id { get; set; }
    public string Numero { get; set; } = string.Empty;
    public int Piso { get; set; }
    public int TipoHabitacionId { get; set; }
    public string Tipo { get; set; } = string.Empty;
    public string? Descripcion { get; set; }
    public int CapacidadAdultos { get; set; }
    public int CapacidadNinos { get; set; }
    public decimal PrecioBasePorNoche { get; set; }
    public decimal TarifaPorNoche { get; set; }
    public int Noches { get; set; }
    public decimal CostoSinImpuestos { get; set; }
    public string? FotoPrincipal { get; set; }
    public List<TOpcionCatalogoHabitacion> Amenidades { get; set; } = [];
}

public class TPaginaCatalogoHabitaciones
{
    public int Pagina { get; set; }
    public int TamanoPagina { get; set; }
    public int TotalRegistros { get; set; }
    public List<THabitacionCatalogo> Habitaciones { get; set; } = [];
}

public class TFotoHabitacionCatalogo
{
    public int Id { get; set; }
    public string Url { get; set; } = string.Empty;
    public string? Descripcion { get; set; }
    public bool EsPrincipal { get; set; }
    public bool EsReferencial { get; set; }
}

public class TDetalleHabitacionCatalogo
{
    public int Id { get; set; }
    public string Numero { get; set; } = string.Empty;
    public string Tipo { get; set; } = string.Empty;
    public string? Descripcion { get; set; }
    public int CapacidadAdultos { get; set; }
    public int CapacidadNinos { get; set; }
    public List<TOpcionCatalogoHabitacion> Amenidades { get; set; } = [];
    public List<TFotoHabitacionCatalogo> Fotos { get; set; } = [];
}
