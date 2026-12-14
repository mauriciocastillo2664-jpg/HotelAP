using Hotel.AccesoDatos.Contexto;
using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfacesAD;
using Hotel.Utilitarios;
using Microsoft.EntityFrameworkCore;

namespace Hotel.AccesoDatos.Implementaciones;

public class CatalogoHabitacionesAD : ICatalogoHabitacionesAD
{
    private readonly HotelContext _contexto;

    public CatalogoHabitacionesAD(HotelContext contexto)
    {
        _contexto = contexto;
    }

    public async Task<Respuesta<TFiltrosCatalogoHabitaciones>> FiltrosAsync(CancellationToken cancellationToken = default)
    {
        var tipos = await _contexto.TiposHabitacion.AsNoTracking().Where(tipo => tipo.Activo)
            .OrderBy(tipo => tipo.Nombre)
            .Select(tipo => new TOpcionCatalogoHabitacion
            {
                Id = tipo.Id,
                Nombre = tipo.Nombre
            })
            .ToListAsync(cancellationToken);
        var amenidades = await _contexto.Amenidades.AsNoTracking()
            .Where(amenidad => amenidad.Habitacions.Any(habitacion => habitacion.Activo && habitacion.TipoHabitacion.Activo))
            .OrderBy(amenidad => amenidad.Nombre)
            .Select(amenidad => new TOpcionCatalogoHabitacion
                    {
                        Id = amenidad.Id,
                        Nombre = amenidad.Nombre
                    })
            .ToListAsync(cancellationToken);
        return new Respuesta<TFiltrosCatalogoHabitaciones>
        {
            Data = new TFiltrosCatalogoHabitaciones
            {
                Tipos = tipos,
                Amenidades = amenidades
            }
        };
    }

    public async Task<Respuesta<TPaginaCatalogoHabitaciones>> BuscarAsync(
        TConsultaCatalogoHabitaciones datos, CancellationToken cancellationToken = default)
    {
        if (datos.TipoHabitacionId.HasValue && !await _contexto.TiposHabitacion
            .AnyAsync(tipo => tipo.Id == datos.TipoHabitacionId && tipo.Activo, cancellationToken))
        {
            return Rechazar<TPaginaCatalogoHabitaciones>("El tipo de habitación ya no está disponible.", 400);
        }
        if (datos.AmenidadIds.Count > 0)
        {
            int existentes = await _contexto.Amenidades.CountAsync(amenidad => datos.AmenidadIds.Contains(amenidad.Id), cancellationToken);
            if (existentes != datos.AmenidadIds.Count)
            {
                return Rechazar<TPaginaCatalogoHabitaciones>("Alguna amenidad no existe. Actualizá los filtros.", 400);
            }
        }

        int noches = datos.FechaFin.DayNumber - datos.FechaInicio.DayNumber;
        int personas = datos.CantidadAdultos + datos.CantidadNinos;
        var consulta = _contexto.Habitaciones.AsNoTracking()
            .Where(habitacion => habitacion.Activo && habitacion.TipoHabitacion.Activo
                && habitacion.EstadoHabitacion.PermiteReservar
                && habitacion.TipoHabitacion.CapacidadAdultos >= datos.CantidadAdultos
                && habitacion.TipoHabitacion.CapacidadAdultos + habitacion.TipoHabitacion.CapacidadNinos >= personas
                && FuncionesCatalogo.HabitacionDisponible(habitacion.Id, datos.FechaInicio, datos.FechaFin, null));
        if (datos.TipoHabitacionId.HasValue)
        {
            consulta = consulta.Where(habitacion => habitacion.TipoHabitacionId == datos.TipoHabitacionId);
        }
        if (datos.HabitacionId.HasValue)
        {
            consulta = consulta.Where(habitacion => habitacion.Id == datos.HabitacionId);
        }
        foreach (int amenidadId in datos.AmenidadIds)
        {
            consulta = consulta.Where(habitacion => habitacion.Amenidads.Any(amenidad => amenidad.Id == amenidadId));
        }

        // Se reutiliza el cálculo del hospedaje en SQL: temporadas, fines de semana y personas adicionales.
        var cotizadas = consulta.Select(habitacion => new
        {
            Habitacion = habitacion,
            Costo = FuncionesCatalogo.CostoHospedaje(habitacion.TipoHabitacionId, datos.FechaInicio, datos.FechaFin, personas)
        }).Select(registro => new
        {
            registro.Habitacion,
            registro.Costo,
            Tarifa = Math.Round(registro.Costo / noches, 2)
        });
        if (datos.PrecioMinimo.HasValue)
        {
            cotizadas = cotizadas.Where(registro => registro.Tarifa >= datos.PrecioMinimo);
        }
        if (datos.PrecioMaximo.HasValue)
        {
            cotizadas = cotizadas.Where(registro => registro.Tarifa <= datos.PrecioMaximo);
        }

        int total = await cotizadas.CountAsync(cancellationToken);
        var ordenadas = datos.Orden switch
        {
            "disponibilidad" => cotizadas.OrderByDescending(registro =>
                    cotizadas.Count(otra => otra.Habitacion.TipoHabitacionId == registro.Habitacion.TipoHabitacionId))
                .ThenBy(registro => registro.Habitacion.TipoHabitacionId)
                .ThenBy(registro => registro.Habitacion.Numero)
                .ThenBy(registro => registro.Habitacion.Id),
            "tarifa-desc" => cotizadas.OrderByDescending(registro => registro.Tarifa)
                .ThenBy(registro => registro.Habitacion.Numero).ThenBy(registro => registro.Habitacion.Id),
            "capacidad" => cotizadas.OrderBy(registro => registro.Habitacion.TipoHabitacion.CapacidadAdultos + registro.Habitacion.TipoHabitacion.CapacidadNinos)
                .ThenBy(registro => registro.Tarifa).ThenBy(registro => registro.Habitacion.Numero).ThenBy(registro => registro.Habitacion.Id),
            _ => cotizadas.OrderBy(registro => registro.Tarifa)
                .ThenBy(registro => registro.Habitacion.Numero).ThenBy(registro => registro.Habitacion.Id)
        };
        var habitaciones = await ordenadas.Skip((datos.Pagina - 1) * datos.TamanoPagina).Take(datos.TamanoPagina)
            .Select(registro => new THabitacionCatalogo
            {
                Id = registro.Habitacion.Id,
                Numero = registro.Habitacion.Numero,
                Piso = registro.Habitacion.Piso,
                TipoHabitacionId = registro.Habitacion.TipoHabitacionId,
                Tipo = registro.Habitacion.TipoHabitacion.Nombre,
                Descripcion = registro.Habitacion.TipoHabitacion.Descripcion,
                CapacidadAdultos = registro.Habitacion.TipoHabitacion.CapacidadAdultos,
                CapacidadNinos = registro.Habitacion.TipoHabitacion.CapacidadNinos,
                PrecioBasePorNoche = registro.Habitacion.TipoHabitacion.PrecioBasePorNoche,
                TarifaPorNoche = registro.Tarifa,
                Noches = noches,
                CostoSinImpuestos = registro.Costo,
                FotoPrincipal = registro.Habitacion.HabitacionFotos.OrderByDescending(foto => foto.EsPrincipal)
                    .ThenBy(foto => foto.Orden).ThenBy(foto => foto.Id).Select(foto => foto.Url).FirstOrDefault(),
                Amenidades = registro.Habitacion.Amenidads.OrderBy(amenidad => amenidad.Nombre)
                    .Select(amenidad => new TOpcionCatalogoHabitacion
                    {
                        Id = amenidad.Id,
                        Nombre = amenidad.Nombre
                    }).ToList()
            }).ToListAsync(cancellationToken);
        return new Respuesta<TPaginaCatalogoHabitaciones>
        {
            Data = new TPaginaCatalogoHabitaciones
            {
                Pagina = datos.Pagina,
                TamanoPagina = datos.TamanoPagina,
                TotalRegistros = total,
                Habitaciones = habitaciones
            }
        };
    }

    public async Task<Respuesta<TDetalleHabitacionCatalogo>> DetalleAsync(int id, CancellationToken cancellationToken = default)
    {
        var detalle = await _contexto.Habitaciones.AsNoTracking()
            .Where(habitacion => habitacion.Id == id && habitacion.Activo && habitacion.TipoHabitacion.Activo && habitacion.EstadoHabitacion.PermiteReservar)
            .Select(habitacion => new TDetalleHabitacionCatalogo
            {
                Id = habitacion.Id,
                Numero = habitacion.Numero,
                Tipo = habitacion.TipoHabitacion.Nombre,
                Descripcion = habitacion.TipoHabitacion.Descripcion,
                CapacidadAdultos = habitacion.TipoHabitacion.CapacidadAdultos,
                CapacidadNinos = habitacion.TipoHabitacion.CapacidadNinos,
                Amenidades = habitacion.Amenidads.OrderBy(amenidad => amenidad.Nombre)
                    .Select(amenidad => new TOpcionCatalogoHabitacion
                    {
                        Id = amenidad.Id,
                        Nombre = amenidad.Nombre
                    }).ToList(),
                Fotos = habitacion.HabitacionFotos.OrderByDescending(foto => foto.EsPrincipal).ThenBy(foto => foto.Orden).ThenBy(foto => foto.Id)
                    .Select(foto => new TFotoHabitacionCatalogo
                    {
                        Id = foto.Id,
                        Url = foto.Url,
                        Descripcion = foto.Descripcion,
                        EsPrincipal = foto.EsPrincipal,
                        EsReferencial = foto.Url.StartsWith("/assets/habitaciones/referenciales/")
                    }).ToList()
            }).SingleOrDefaultAsync(cancellationToken);
        return detalle == null ? Rechazar<TDetalleHabitacionCatalogo>("La habitación no está disponible en el catálogo.", 404)
            : new Respuesta<TDetalleHabitacionCatalogo> { Data = detalle };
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
