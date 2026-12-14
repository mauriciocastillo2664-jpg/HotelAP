using System.ComponentModel.DataAnnotations.Schema;

namespace Hotel.Dominio.EntidadesTipadas;

public class TCotizacionReserva
{
    public decimal Hospedaje { get; set; }
    public decimal TodoIncluido { get; set; }
    public decimal Descuento { get; set; }
    public decimal PorcentajeIva { get; set; }
    public decimal PorcentajeAnticipo { get; set; }
    [NotMapped]
    public decimal Impuestos { get; set; }
    [NotMapped]
    public decimal Total { get; set; }
    [NotMapped]
    public decimal Anticipo { get; set; }
    [NotMapped]
    public decimal Saldo => Total - Anticipo;
}
