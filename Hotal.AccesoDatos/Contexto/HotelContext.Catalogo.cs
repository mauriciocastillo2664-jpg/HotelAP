using Microsoft.EntityFrameworkCore;

namespace Hotel.AccesoDatos.Contexto;

// Las funciones permanecen en un archivo parcial para conservar el scaffold del contexto.
public partial class HotelContext
{
    partial void OnModelCreatingPartial(ModelBuilder modelBuilder)
    {
        modelBuilder.HasDbFunction(typeof(FuncionesCatalogo).GetMethod(nameof(FuncionesCatalogo.HabitacionDisponible))!)
            .HasName("fn_HabitacionDisponible").HasSchema("dbo");
        modelBuilder.HasDbFunction(typeof(FuncionesCatalogo).GetMethod(nameof(FuncionesCatalogo.CostoHospedaje))!)
            .HasName("fn_CostoHospedaje").HasSchema("dbo");
    }
}

public static class FuncionesCatalogo
{
    public static bool HabitacionDisponible(int habitacionId, DateOnly inicio, DateOnly fin, int? excluirReservacionId)
    {
        throw new InvalidOperationException("Esta función debe ejecutarse en SQL Server.");
    }

    public static decimal CostoHospedaje(int tipoHabitacionId, DateOnly inicio, DateOnly fin, int personas)
    {
        throw new InvalidOperationException("Esta función debe ejecutarse en SQL Server.");
    }
}
