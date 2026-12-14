using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace Hotel.AccesoDatos.Contexto;

public sealed class HotelContextDiseno : IDesignTimeDbContextFactory<HotelContext>
{
    public HotelContext CreateDbContext(string[] args)
    {
        var opciones = new DbContextOptionsBuilder<HotelContext>();
        opciones.UseSqlServer(Environment.GetEnvironmentVariable("ConnectionStrings__DefaultConnection"));
        return new HotelContext(opciones.Options);
    }
}
