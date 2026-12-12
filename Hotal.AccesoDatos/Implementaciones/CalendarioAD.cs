using Hotel.AccesoDatos.Contexto;
using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfacesAD;
using Hotel.Utilitarios;
using Microsoft.EntityFrameworkCore;
namespace Hotel.AccesoDatos.Implementaciones;

public class CalendarioAD(HotelContext contexto) : ICalendarioAD
{
    public async Task<Respuesta<TCalendarioHotel>> ConsultarAsync(DateOnly inicio, DateOnly fin, int pagina, int? tipoId, int usuarioId, CancellationToken cancellationToken)
    {
        var consulta = contexto.Habitaciones.AsNoTracking().Where(h => h.Activo);
        if (tipoId.HasValue)
        {
            consulta = consulta.Where(h => h.TipoHabitacionId == tipoId.Value);
        }
        int total = await consulta.CountAsync(cancellationToken);
        var habitaciones = await consulta.OrderBy(h => h.Numero).ThenBy(h => h.Id)
            .Skip((pagina - 1) * 30).Take(30).Select(h => new THabitacionCalendario
            {
                Id = h.Id,
                Numero = h.Numero,
                Tipo = h.TipoHabitacion.Nombre,
                Bloqueada = !h.EstadoHabitacion.PermiteReservar || !h.TipoHabitacion.Activo
            }).ToListAsync(cancellationToken);
        var ids = habitaciones.Select(h => h.Id).ToList();
        var eventos = await contexto.ReservacionHabitaciones.AsNoTracking()
            .Where(h => ids.Contains(h.HabitacionId) && h.Reservacion.FechaInicio < fin && h.Reservacion.FechaFin > inicio
                && (h.Reservacion.EstadoReservacionId == 1 || h.Reservacion.EstadoReservacionId == 2 || h.Reservacion.EstadoReservacionId == 3))
            .Select(h => new TEventoCalendario
            {
                ReservacionId = h.ReservacionId,
                HabitacionId = h.HabitacionId,
                Codigo = h.Reservacion.Codigo,
                Entrada = h.Reservacion.FechaInicio,
                Salida = h.Reservacion.FechaFin,
                Estado = h.Reservacion.EstadoReservacion.Nombre
            }).ToListAsync(cancellationToken);
        return new Respuesta<TCalendarioHotel>
        {
            Data = new TCalendarioHotel { TotalHabitaciones = total, Habitaciones = habitaciones, Eventos = eventos }
        };
    }
}
