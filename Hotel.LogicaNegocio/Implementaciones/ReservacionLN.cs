using AutoMapper;
using Hotel.Dominio.Entidades;
using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfacesAD;
using Hotel.Dominio.InterfazLN;
using Hotel.Utilitarios;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Hotel.LogicaNegocio.Implementaciones;

public class ReservacionLN : BaseHospedajeLN<ReservacionLN>, IReservacionLN
{
    private readonly IHospedajeAD _hospedaje;
    private readonly ICorreoReservacionLN _correoReservacion;

    public ReservacionLN(
        IUnidadTrabajoEF unidad,
        IMapper mapper,
        ILogger<ReservacionLN> logger, IHospedajeAD hospedaje, ICorreoReservacionLN correoReservacion)
        : base(unidad, mapper, logger)
    {
        _hospedaje = hospedaje;
        _correoReservacion = correoReservacion;
    }

    public async Task<Respuesta<List<TReservacion>>> ListarAsync(int usuarioId, int pagina = 1, int tamanoPagina = 20, CancellationToken cancellationToken = default)
    {
        if (!PaginacionValida(pagina, tamanoPagina))
        {
            return Fallar<List<TReservacion>>("Revise la página y el tamaño solicitado (1 a 100).", 400);
        }

        bool personal = await TienePermisoAsync(usuarioId, "Reservaciones.Leer", cancellationToken);
        var usuario = await _unidadDeTrabajo.Repositorio<Usuario>().Consultar()
            .Where(dato => dato.Id == usuarioId && dato.EstadoUsuario.PermiteAcceso)
            .Select(dato => new { dato.ClienteId })
            .SingleOrDefaultAsync(cancellationToken);
        if (usuario == null || (!personal && usuario.ClienteId == null))
        {
            return Fallar<List<TReservacion>>("No tiene permiso para consultar estas reservaciones.", 403);
        }

        var consulta = _unidadDeTrabajo.Repositorio<Reservacion>().Consultar();
        if (!personal)
        {
            consulta = consulta.Where(dato => dato.ClienteId == usuario!.ClienteId);
        }

        var resultados = await consulta
            .OrderBy(dato => dato.Id)
            .Skip((pagina - 1) * tamanoPagina)
            .Take(tamanoPagina)
            .Select(dato => new TReservacion
            {
                TodoIncluido = dato.TodoIncluido,
                TarifaTodoIncluidoAdulto = dato.TarifaTodoIncluidoAdulto,
                TarifaTodoIncluidoNino = dato.TarifaTodoIncluidoNino,
                MontoTodoIncluido = dato.MontoTodoIncluido,
                Id = dato.Id,
                Codigo = dato.Codigo,
                ClienteId = dato.ClienteId,
                ClienteNombre = dato.Cliente.Nombres + " " + dato.Cliente.Apellidos,
                FechaInicio = dato.FechaInicio,
                FechaFin = dato.FechaFin,
                CantidadAdultos = dato.CantidadAdultos,
                CantidadNinos = dato.CantidadNinos,
                EstadoReservacionId = dato.EstadoReservacionId,
                DescuentoId = dato.DescuentoId,
                Subtotal = dato.Subtotal,
                Descuento = dato.Descuento,
                Impuestos = dato.Impuestos,
                Total = dato.Total,
                AnticipoRequerido = dato.AnticipoRequerido,
                Observaciones = dato.Observaciones,
                MotivoCancelacion = dato.MotivoCancelacion,
                UsuarioCreacionId = dato.UsuarioCreacionId,
                FechaCreacion = dato.FechaCreacion,
                RowVersion = dato.RowVersion
            })
            .ToListAsync(cancellationToken);

        return new Respuesta<List<TReservacion>>
        {
            Data = resultados
        };
    }

    public async Task<Respuesta<TReservacion>> ObtenerAsync(int id, int usuarioId, CancellationToken cancellationToken = default)
    {
        if (!await PuedeConsultarReservacionAsync(id, usuarioId, cancellationToken))
        {
            return Fallar<TReservacion>("No tiene permiso para consultar esta reservación.", 403);
        }

        var resultado = await _unidadDeTrabajo.Repositorio<Reservacion>().Consultar()
            .Where(dato => dato.Id == id)
            .Select(dato => new TReservacion
            {
                TodoIncluido = dato.TodoIncluido,
                TarifaTodoIncluidoAdulto = dato.TarifaTodoIncluidoAdulto,
                TarifaTodoIncluidoNino = dato.TarifaTodoIncluidoNino,
                MontoTodoIncluido = dato.MontoTodoIncluido,
                Id = dato.Id,
                Codigo = dato.Codigo,
                ClienteId = dato.ClienteId,
                ClienteNombre = dato.Cliente.Nombres + " " + dato.Cliente.Apellidos,
                FechaInicio = dato.FechaInicio,
                FechaFin = dato.FechaFin,
                CantidadAdultos = dato.CantidadAdultos,
                CantidadNinos = dato.CantidadNinos,
                EstadoReservacionId = dato.EstadoReservacionId,
                DescuentoId = dato.DescuentoId,
                Subtotal = dato.Subtotal,
                Descuento = dato.Descuento,
                Impuestos = dato.Impuestos,
                Total = dato.Total,
                AnticipoRequerido = dato.AnticipoRequerido,
                Observaciones = dato.Observaciones,
                MotivoCancelacion = dato.MotivoCancelacion,
                UsuarioCreacionId = dato.UsuarioCreacionId,
                FechaCreacion = dato.FechaCreacion,
                RowVersion = dato.RowVersion
            })
            .SingleOrDefaultAsync(cancellationToken);

        if (resultado == null)
        {
            return Fallar<TReservacion>("No existe la reservación solicitada.", 404);
        }

        return new Respuesta<TReservacion>
        {
            Data = resultado
        };
    }

    public async Task<Respuesta<TCotizacionReserva>> CotizarAsync(
        TCrearReservacion datos, int usuarioId, CancellationToken cancellationToken)
    {
        if (!FechasValidas(datos.FechaInicio, datos.FechaFin, datos.CantidadAdultos, datos.CantidadNinos)
            || datos.FechaInicio < DateOnly.FromDateTime(DateTime.UtcNow.AddHours(-6))
            || !datos.DistribucionValida() || datos.HabitacionId < 1
            || datos.CodigoDescuento?.Length > 20)
        {
            return Fallar<TCotizacionReserva>("Revise las fechas, los huéspedes y el código de descuento.", 400);
        }

        // Una sola consulta para autorizar tanto al titular como al personal de recepción.
        bool autorizado = await _unidadDeTrabajo.Repositorio<Usuario>().Consultar()
            .AnyAsync(u => u.Id == usuarioId && u.EstadoUsuario.PermiteAcceso
                && ((u.ClienteId == datos.ClienteId && u.Cliente!.EstadoUsuario.PermiteAcceso)
                    || u.Rols.Any(rol => rol.Permisos.Any(p => p.Codigo == "Reservaciones.Crear"))),
                cancellationToken);
        if (!autorizado)
        {
            return Fallar<TCotizacionReserva>("No tiene permiso para cotizar esta estadía.", 403);
        }

        var precio = await _hospedaje.CotizarAsync(datos, cancellationToken);
        if (precio == null)
        {
            return Fallar<TCotizacionReserva>("Revise la disponibilidad, la capacidad y la vigencia del descuento.", 400);
        }

        var baseImponible = precio.Hospedaje - precio.Descuento + precio.TodoIncluido;
        precio.Impuestos = Math.Round(baseImponible * precio.PorcentajeIva / 100m, 2, MidpointRounding.AwayFromZero);
        precio.Total = baseImponible + precio.Impuestos;
        precio.Anticipo = Math.Round(precio.Total * precio.PorcentajeAnticipo / 100m, 2, MidpointRounding.AwayFromZero);
        if (precio.Total > 99999999.99m || (datos.TodoIncluido && precio.TodoIncluido <= 0))
        {
            return Fallar<TCotizacionReserva>("No se puede cotizar esta estadía con las tarifas actuales.", 400);
        }
        return new Respuesta<TCotizacionReserva> { Data = precio };
    }

    public async Task<Respuesta<TReservacion>> InsertarAsync(
        TCrearReservacion datos,
        int usuarioId,
        CancellationToken cancellationToken = default)
    {
        if (!FechasValidas(datos.FechaInicio, datos.FechaFin, datos.CantidadAdultos, datos.CantidadNinos)
            || !datos.DistribucionValida()
            || (datos.HabitacionesAdicionales.Count > 0 && !datos.TotalEsperado.HasValue)
            || datos.ClienteId < 1 || datos.HabitacionId < 1
            || datos.Observaciones?.Length > 300 || datos.CodigoDescuento?.Length > 20)
        {
            return Fallar<TReservacion>("Revise las fechas, los huéspedes y los datos de la reservación.", 400);
        }

        if (datos.TodoIncluido && (!TarifaEsperadaValida(datos.TarifaAdultoEsperada)
            || !TarifaEsperadaValida(datos.TarifaNinoEsperada)))
        {
            return Fallar<TReservacion>("Consulte las tarifas vigentes del todo incluido antes de reservar.", 400);
        }

        bool personal = await TienePermisoAsync(usuarioId, "Reservaciones.Crear", cancellationToken);
        bool propietario = await _unidadDeTrabajo.Repositorio<Usuario>().Consultar()
            .AnyAsync(usuario => usuario.Id == usuarioId && usuario.EstadoUsuario.PermiteAcceso
                && usuario.ClienteId == datos.ClienteId, cancellationToken);
        if (!personal && !propietario)
        {
            return Fallar<TReservacion>("No tiene permiso para crear esta reservación.", 403);
        }

        if (datos.TotalEsperado.HasValue)
        {
            var cotizacion = await CotizarAsync(datos, usuarioId, cancellationToken);
            if (!cotizacion.Success || cotizacion.Data?.Total != datos.TotalEsperado)
            {
                return Fallar<TReservacion>("Cambió la disponibilidad o el precio. Actualice la cotización antes de confirmar.", 409);
            }
        }

        var resultado = await _hospedaje.CrearReservacionAsync(datos, usuarioId, cancellationToken);
        if (!resultado.Success)
        {
            return Fallar<TReservacion>(resultado.Error, resultado.EstadoHttp);
        }

        await _correoReservacion.EncolarAsync(resultado.Data, usuarioId, false, cancellationToken);
        return await ObtenerAsync(resultado.Data, usuarioId, cancellationToken);
    }

    public async Task<Respuesta<bool>> ModificarAsync(
        TModificarReservacion datos,
        int usuarioId,
        CancellationToken cancellationToken = default)
    {
        if (!FechasValidas(datos.FechaInicio, datos.FechaFin, datos.CantidadAdultos, datos.CantidadNinos))
        {
            return Fallar<bool>("Revise el intervalo de fechas y la cantidad de huéspedes.", 400);
        }

        int? clienteId = await ClienteAutorizadoAsync(datos.ReservacionId, usuarioId, "Reservaciones.Modificar", cancellationToken);
        if (clienteId == -1)
        {
            return Fallar<bool>("No tiene permiso para modificar esta reservación.", 403);
        }

        var parametros = new Dictionary<string, object?>
        {
            ["@ReservacionId"] = datos.ReservacionId,
            ["@Inicio"] = datos.FechaInicio.ToDateTime(TimeOnly.MinValue),
            ["@Fin"] = datos.FechaFin.ToDateTime(TimeOnly.MinValue),
            ["@Adultos"] = datos.CantidadAdultos,
            ["@Ninos"] = datos.CantidadNinos,
            ["@UsuarioId"] = usuarioId,
            ["@ClienteId"] = clienteId
        };

        return await _hospedaje.EjecutarOperacionAsync(
            OperacionHospedaje.ModificarReservacion, parametros, cancellationToken);
    }

    public async Task<Respuesta<bool>> CancelarAsync(
        int reservacionId,
        string motivo,
        int usuarioId,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(motivo) || motivo.Length > 300)
        {
            return Fallar<bool>("Indique un motivo de cancelación de hasta 300 caracteres.", 400);
        }

        int? clienteId = await ClienteAutorizadoAsync(reservacionId, usuarioId, "Reservaciones.Cancelar", cancellationToken);
        if (clienteId == -1)
        {
            return Fallar<bool>("No tiene permiso para cancelar esta reservación.", 403);
        }

        var parametros = new Dictionary<string, object?>
        {
            ["@ReservacionId"] = reservacionId,
            ["@Motivo"] = motivo.Trim(),
            ["@UsuarioId"] = usuarioId,
            ["@ClienteId"] = clienteId
        };

        return await _hospedaje.EjecutarOperacionAsync(
            OperacionHospedaje.CancelarReservacion, parametros, cancellationToken);
    }

    public Task<Respuesta<List<TDisponibilidad>>> BuscarDisponibilidadAsync(
        TConsultaDisponibilidad datos,
        int pagina = 1,
        int tamanoPagina = 20,
        CancellationToken cancellationToken = default)
    {
        if (!PaginacionValida(pagina, tamanoPagina)
            || !FechasValidas(datos.FechaInicio, datos.FechaFin, datos.CantidadAdultos, datos.CantidadNinos))
        {
            return Task.FromResult(Fallar<List<TDisponibilidad>>("Revise fechas, capacidad y paginación.", 400));
        }

        return _hospedaje.BuscarDisponibilidadAsync(datos, pagina, tamanoPagina, cancellationToken);
    }

    private async Task<int?> ClienteAutorizadoAsync(
        int reservacionId,
        int usuarioId,
        string permiso,
        CancellationToken cancellationToken)
    {
        if (await TienePermisoAsync(usuarioId, permiso, cancellationToken))
        {
            return null;
        }

        var usuario = await _unidadDeTrabajo.Repositorio<Usuario>().Consultar()
            .Where(dato => dato.Id == usuarioId && dato.EstadoUsuario.PermiteAcceso)
            .Select(dato => new { dato.ClienteId })
            .SingleOrDefaultAsync(cancellationToken);
        if (usuario?.ClienteId == null)
        {
            return -1;
        }

        bool propia = await _unidadDeTrabajo.Repositorio<Reservacion>().Consultar()
            .AnyAsync(dato => dato.Id == reservacionId && dato.ClienteId == usuario.ClienteId, cancellationToken);
        if (!propia)
        {
            return -1;
        }

        return usuario.ClienteId;
    }
    private static bool TarifaEsperadaValida(decimal? tarifa)
    {
        return tarifa.HasValue && tarifa.Value > 0 && tarifa.Value <= 1000000
            && decimal.Round(tarifa.Value, 2) == tarifa.Value;
    }

}
