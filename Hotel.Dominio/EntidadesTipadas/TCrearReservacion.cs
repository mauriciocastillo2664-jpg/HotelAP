namespace Hotel.Dominio.EntidadesTipadas;

public class TCrearReservacion
{
    public decimal? TotalEsperado { get; set; }

    public bool TodoIncluido { get; set; }

    public decimal? TarifaAdultoEsperada { get; set; }

    public decimal? TarifaNinoEsperada { get; set; }

    public int ClienteId { get; set; }

    public int HabitacionId { get; set; }

    public List<int> HabitacionesAdicionales { get; set; } = [];

    public bool DistribucionValida()
    {
        if (HabitacionesAdicionales == null || HabitacionesAdicionales.Count >= 20)
        {
            return false;
        }

        int cantidad = HabitacionesAdicionales.Count + 1;
        return CantidadAdultos >= cantidad && CantidadAdultos <= 20
            && CantidadNinos >= 0 && CantidadNinos <= 20
            && CantidadAdultos % cantidad == 0 && CantidadNinos % cantidad == 0
            && HabitacionesAdicionales.All(id => id > 0 && id != HabitacionId)
            && HabitacionesAdicionales.Distinct().Count() == cantidad - 1;
    }

    public DateOnly FechaInicio { get; set; }

    public DateOnly FechaFin { get; set; }

    public int CantidadAdultos { get; set; }

    public int CantidadNinos { get; set; }

    public string? CodigoDescuento { get; set; }

    public string? Observaciones { get; set; }
}
