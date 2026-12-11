namespace Hotel.Dominio.EntidadesTipadas;

// lo que suma la cuenta de una reservación, línea por línea, para mostrarlo antes de cobrar
public class TDetalleCuenta
{
    public int ReservacionId { get; set; }

    public string Codigo { get; set; } = string.Empty;

    public List<TLineaCuenta> Lineas { get; set; } = new();

    public List<TAbonoCuenta> Abonos { get; set; } = new();

    public decimal Total { get; set; }

    public decimal Pagado { get; set; }

    public decimal Saldo { get; set; }
}

public class TLineaCuenta
{
    // Hospedaje, Descuento, Impuesto, Cargo, Restaurante o Ajuste
    public string Tipo { get; set; } = string.Empty;

    public string Descripcion { get; set; } = string.Empty;

    public string? Detalle { get; set; }

    public DateTime? Fecha { get; set; }

    public decimal Monto { get; set; }
}

public class TAbonoCuenta
{
    public DateTime Fecha { get; set; }

    public string Metodo { get; set; } = string.Empty;

    public string? Referencia { get; set; }

    public decimal Monto { get; set; }
}
