using System.Text.RegularExpressions;
using AutoMapper;
using Hotel.Dominio.Entidades;
using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfacesAD;
using Hotel.Dominio.InterfazLN;
using Hotel.Utilitarios;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Hotel.LogicaNegocio.Implementaciones;

public class HuespedReservacionLN : BaseHospedajeLN<HuespedReservacionLN>, IHuespedReservacionLN
{

    private readonly IHuespedReservacionAD _huespedes;

    public HuespedReservacionLN(
        IUnidadTrabajoEF unidad,
        IMapper mapper,
        ILogger<HuespedReservacionLN> logger,
        IHuespedReservacionAD huespedes)
        : base(unidad, mapper, logger)
    {
        _huespedes = huespedes;

    }

    public async Task<Respuesta<List<THuespedReservacion>>> ListarAsync(int reservacionId, int usuarioId, int pagina = 1, int tamanoPagina = 20, CancellationToken cancellationToken = default)
    {
        if (!PaginacionValida(pagina, tamanoPagina))
        {
            return Fallar<List<THuespedReservacion>>("Revise la página y el tamaño solicitado (1 a 100).", 400);
        }

        if (!await PuedeConsultarReservacionAsync(reservacionId, usuarioId, cancellationToken))
        {
            return Fallar<List<THuespedReservacion>>("No tiene permiso para consultar esta reservación.", 403);
        }

        var consulta = _unidadDeTrabajo.Repositorio<HuespedReservacion>().Consultar()
            .Where(dato => dato.ReservacionId == reservacionId);

        var resultados = await consulta
            .OrderBy(dato => dato.Id)
            .Skip((pagina - 1) * tamanoPagina)
            .Take(tamanoPagina)
            .Select(dato => new THuespedReservacion
            {
                Id = dato.Id,
                ReservacionId = dato.ReservacionId,
                NombreCompleto = dato.NombreCompleto,
                TipoIdentificacionId = dato.TipoIdentificacionId,
                NumeroIdentificacion = dato.NumeroIdentificacion,
                EsMenor = dato.EsMenor,
                EsTitular = dato.EsTitular
            })
            .ToListAsync(cancellationToken);

        return new Respuesta<List<THuespedReservacion>>
        {
            Data = resultados
        };
    }


    public async Task<Respuesta<TRegistroHuespedes>> ObtenerRegistroAsync(
        int reservacionId, int usuarioId, CancellationToken cancellationToken = default)
    {
        if (reservacionId <= 0)
            return Fallar<TRegistroHuespedes>("Indique una reservación válida.", 400);
        if (!await PuedeConsultarReservacionAsync(reservacionId, usuarioId, cancellationToken))
            return Fallar<TRegistroHuespedes>("No tiene permiso para consultar estos huéspedes.", 403);

        var reserva = await _unidadDeTrabajo.Repositorio<Reservacion>().Consultar().AsNoTracking()
            .SingleOrDefaultAsync(r => r.Id == reservacionId, cancellationToken);
        if (reserva == null)
            return Fallar<TRegistroHuespedes>("No existe la reservación.", 404);
        var lista = await ListarAsync(reservacionId, usuarioId, 1, 100, cancellationToken);
        var huespedes = lista.Data ?? [];
        var hoy = DateOnly.FromDateTime(DateTimeOffset.UtcNow.ToOffset(TimeSpan.FromHours(-6)).DateTime);
        bool puedeEditar = await TienePermisoAsync(usuarioId, "Reservaciones.Modificar", cancellationToken)
            || await TienePermisoAsync(usuarioId, "Estadias.CheckIn", cancellationToken)
            || (await TienePermisoAsync(usuarioId, "Reservaciones.Propias", cancellationToken)
                && await _unidadDeTrabajo.Repositorio<Usuario>().Consultar()
                    .AnyAsync(u => u.Id == usuarioId && u.ClienteId == reserva.ClienteId, cancellationToken));
        return new Respuesta<TRegistroHuespedes>
        {
            Data = new TRegistroHuespedes
            {
                ReservacionId = reserva.Id,
                RowVersion = reserva.RowVersion,
                CantidadAdultos = reserva.CantidadAdultos,
                CantidadNinos = reserva.CantidadNinos,
                PermiteEditar = puedeEditar && reserva.EstadoReservacionId is 1 or 2 && reserva.FechaFin > hoy,
                Completo = huespedes.Count(h => !h.EsMenor) == reserva.CantidadAdultos
                    && huespedes.Count(h => h.EsMenor) == reserva.CantidadNinos
                    && huespedes.Count(h => h.EsTitular && !h.EsMenor) == 1
                    && huespedes.All(h => h.NombreCompleto.Trim().Length >= 3
                        && (h.EsMenor || (h.TipoIdentificacionId.HasValue && !string.IsNullOrWhiteSpace(h.NumeroIdentificacion))))
                    && huespedes.Where(h => h.TipoIdentificacionId.HasValue)
                        .GroupBy(h => new { h.TipoIdentificacionId, Numero = h.NumeroIdentificacion?.Trim().ToUpperInvariant() })
                        .All(grupo => grupo.Count() == 1),
                Huespedes = huespedes
            }
        };
    }

    public async Task<Respuesta<TRegistroHuespedes>> GuardarAsync(
        int reservacionId, TGuardarAcompanantes datos, int usuarioId, CancellationToken cancellationToken = default)
    {
        if (reservacionId <= 0 || datos == null || datos.RowVersion?.Length != 8
            || datos.Acompanantes == null || datos.Acompanantes.Count > 39)
            return Fallar<TRegistroHuespedes>("Revise la reserva, su versión y la cantidad de acompañantes.", 400);
        foreach (var huesped in datos.Acompanantes)
        {
            if (huesped == null || string.IsNullOrWhiteSpace(huesped.NombreCompleto)
                || huesped.NombreCompleto.Trim().Length is < 3 or > 200
                || huesped.TipoIdentificacionId <= 0 || huesped.NumeroIdentificacion?.Trim().Length > 30
                || (!huesped.EsMenor && (huesped.TipoIdentificacionId == null || string.IsNullOrWhiteSpace(huesped.NumeroIdentificacion)))
                || huesped.TipoIdentificacionId.HasValue != !string.IsNullOrWhiteSpace(huesped.NumeroIdentificacion))
                return Fallar<TRegistroHuespedes>("Revise nombres y documentos. Cada adulto requiere identificación; en menores es opcional.", 400);
            huesped.NombreCompleto = huesped.NombreCompleto.Trim();
            huesped.NumeroIdentificacion = huesped.NumeroIdentificacion?.Trim().ToUpperInvariant();
        }
        var idsDocumento = datos.Acompanantes
            .Where(h => h.TipoIdentificacionId.HasValue)
            .Select(h => h.TipoIdentificacionId!.Value)
            .Distinct()
            .ToArray();
        if (idsDocumento.Length > 0)
        {
            var tipos = await _unidadDeTrabajo.Repositorio<TipoIdentificacion>().Consultar()
                .Where(tipo => idsDocumento.Contains(tipo.Id))
                .ToDictionaryAsync(tipo => tipo.Id, tipo => tipo.Nombre, cancellationToken);

            foreach (var huesped in datos.Acompanantes)
            {
                if (huesped.TipoIdentificacionId is not int tipoId)
                    continue;

                if (!tipos.TryGetValue(tipoId, out var nombre))
                    return Fallar<TRegistroHuespedes>("El tipo de identificación no existe.", 400);

                string numero = huesped.NumeroIdentificacion!;
                switch (nombre.Trim().ToLowerInvariant())
                {
                    case "cédula de identidad":
                    case "cedula de identidad":
                        if (!Regex.IsMatch(numero, @"^(?:[1-9][0-9]{8}|[1-9]-[0-9]{4}-[0-9]{4})$"))
                            return Fallar<TRegistroHuespedes>("La cédula debe tener 9 dígitos, con o sin guiones.", 400);
                        break;
                    case "dimex":
                        if (!Regex.IsMatch(numero, @"^[1-9][0-9]{10,11}$"))
                            return Fallar<TRegistroHuespedes>("El DIMEX debe tener 11 o 12 dígitos.", 400);
                        break;
                }
            }
        }

        var resultado = await _huespedes.GuardarAsync(reservacionId, datos, usuarioId, cancellationToken);
        if (!resultado.Success)
            return Fallar<TRegistroHuespedes>(resultado.Error, resultado.EstadoHttp);
        return await ObtenerRegistroAsync(reservacionId, usuarioId, cancellationToken);
    }
}
