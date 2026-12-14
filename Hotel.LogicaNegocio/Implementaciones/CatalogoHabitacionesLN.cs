using Hotel.Dominio.Entidades;
using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfacesAD;
using Hotel.Dominio.InterfazLN;
using Hotel.Utilitarios;
using Microsoft.EntityFrameworkCore;

namespace Hotel.LogicaNegocio.Implementaciones;

public class CatalogoHabitacionesLN : ICatalogoHabitacionesLN
{
    private readonly IUnidadTrabajoEF _unidadDeTrabajo;
    private readonly IAutorizacionLN _autorizacion;
    private readonly ICatalogoHabitacionesAD _catalogo;

    public CatalogoHabitacionesLN(IUnidadTrabajoEF unidadDeTrabajo, IAutorizacionLN autorizacion, ICatalogoHabitacionesAD catalogo)
    {
        _unidadDeTrabajo = unidadDeTrabajo;
        _autorizacion = autorizacion;
        _catalogo = catalogo;
    }

    public async Task<Respuesta<TFiltrosCatalogoHabitaciones>> FiltrosAsync(int usuarioId, CancellationToken cancellationToken = default)
    {
        if (!await _autorizacion.TienePermisoAsync(usuarioId, "Habitaciones.Leer", cancellationToken))
        {
            return Rechazar<TFiltrosCatalogoHabitaciones>("No tiene permiso para consultar habitaciones.", 403);
        }
        int maximo = await MaximoNochesAsync(cancellationToken);
        if (maximo <= 0)
        {
            return Rechazar<TFiltrosCatalogoHabitaciones>("Falta configurar el máximo de noches del hotel.", 503);
        }
        var resultado = await _catalogo.FiltrosAsync(cancellationToken);
        if (resultado.Data != null)
        {
            resultado.Data.MaximoNoches = maximo;
            var tarifas = await _unidadDeTrabajo.Repositorio<Parametro>().Consultar()
                .Where(p => p.Clave == "TodoIncluidoAdultoPorNoche" || p.Clave == "TodoIncluidoNinoPorNoche")
                .ToDictionaryAsync(p => p.Clave, p => p.Valor, cancellationToken);
            resultado.Data.TodoIncluidoAdultoPorNoche = LeerTarifa(tarifas, "TodoIncluidoAdultoPorNoche");
            resultado.Data.TodoIncluidoNinoPorNoche = LeerTarifa(tarifas, "TodoIncluidoNinoPorNoche");
        }
        return resultado;
    }

    public async Task<Respuesta<TPaginaCatalogoHabitaciones>> BuscarAsync(
        TConsultaCatalogoHabitaciones datos, int usuarioId, CancellationToken cancellationToken = default)
    {
        if (!await _autorizacion.TienePermisoAsync(usuarioId, "Habitaciones.Leer", cancellationToken))
        {
            return Rechazar<TPaginaCatalogoHabitaciones>("No tiene permiso para consultar habitaciones.", 403);
        }
        var hoy = DateOnly.FromDateTime(DateTimeOffset.UtcNow.ToOffset(TimeSpan.FromHours(-6)).DateTime);
        if (datos == null || datos.FechaInicio < hoy || datos.FechaFin <= datos.FechaInicio
            || datos.CantidadAdultos is < 1 or > 20 || datos.CantidadNinos is < 0 or > 20
            || datos.Pagina < 1 || datos.TamanoPagina is < 1 or > 50
            || (long)(datos.Pagina - 1) * datos.TamanoPagina > int.MaxValue
            || datos.TipoHabitacionId <= 0 || datos.HabitacionId <= 0
            || datos.PrecioMinimo < 0 || datos.PrecioMaximo < 0 || datos.PrecioMinimo > datos.PrecioMaximo
            || datos.AmenidadIds == null || datos.AmenidadIds.Count > 20 || datos.AmenidadIds.Any(id => id <= 0)
            || datos.Orden is not ("tarifa-asc" or "tarifa-desc" or "capacidad" or "disponibilidad"))
        {
            return Rechazar<TPaginaCatalogoHabitaciones>("Revise las fechas, la capacidad, los precios y los filtros del catálogo.", 400);
        }
        int maximo = await MaximoNochesAsync(cancellationToken);
        if (maximo <= 0)
        {
            return Rechazar<TPaginaCatalogoHabitaciones>("Falta configurar el máximo de noches del hotel.", 503);
        }
        if (datos.FechaFin.DayNumber - datos.FechaInicio.DayNumber > maximo)
        {
            return Rechazar<TPaginaCatalogoHabitaciones>($"La consulta admite hasta {maximo} noches por reservación.", 400);
        }
        datos.AmenidadIds = datos.AmenidadIds.Distinct().Order().ToList();
        return await _catalogo.BuscarAsync(datos, cancellationToken);
    }

    public async Task<Respuesta<TDetalleHabitacionCatalogo>> DetalleAsync(int id, int usuarioId, CancellationToken cancellationToken = default)
    {
        if (!await _autorizacion.TienePermisoAsync(usuarioId, "Habitaciones.Leer", cancellationToken))
        {
            return Rechazar<TDetalleHabitacionCatalogo>("No tiene permiso para consultar habitaciones.", 403);
        }
        return id <= 0 ? Rechazar<TDetalleHabitacionCatalogo>("El identificador debe ser positivo.", 400)
            : await _catalogo.DetalleAsync(id, cancellationToken);
    }

    private static decimal LeerTarifa(Dictionary<string, string> tarifas, string clave)
    {
        if (tarifas.TryGetValue(clave, out string? texto)
            && decimal.TryParse(texto, System.Globalization.NumberStyles.AllowDecimalPoint,
                System.Globalization.CultureInfo.InvariantCulture, out decimal valor)
            && valor > 0 && valor <= 1000000 && decimal.Round(valor, 2) == valor)
        {
            return valor;
        }
        return 0;
    }

    private async Task<int> MaximoNochesAsync(CancellationToken cancellationToken)
    {
        string? valor = await _unidadDeTrabajo.Repositorio<Parametro>().Consultar()
            .Where(parametro => parametro.Clave == "MaxNochesPorReserva").Select(parametro => parametro.Valor)
            .SingleOrDefaultAsync(cancellationToken);
        return int.TryParse(valor, out int maximo) ? maximo : 0;
    }

    private static Respuesta<T> Rechazar<T>(string mensaje, int estadoHttp)
    {
        return new Respuesta<T>
        {
            Success = false,
            Error = mensaje,
            EstadoHttp = estadoHttp
        };
    }
}
