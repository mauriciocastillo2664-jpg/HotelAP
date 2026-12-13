using AutoMapper;
using Hotel.Dominio.Entidades;
using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfacesAD;
using Hotel.Dominio.InterfazLN;
using Hotel.Utilitarios;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Hotel.LogicaNegocio.Implementaciones;

public class PagoLN : BaseLN<PagoLN>, IPagoLN
{
    private readonly IAutorizacionLN _autorizacion;

    public PagoLN(
        IUnidadTrabajoEF unidadDeTrabajo,
        IMapper mapper,
        IAutorizacionLN autorizacion,
        ILogger<PagoLN> logger)
        : base(unidadDeTrabajo, logger, mapper)
    {
        _autorizacion = autorizacion;
    }

    // La identidad llega desde claims validados y se contrasta con permisos y pertenencia en la base.
    public async Task<Respuesta<List<TPago>>> ListarPorClienteAsync(
        int clienteId,
        int usuarioId,
        int pagina = 1,
        int tamanoPagina = 20,
        CancellationToken cancellationToken = default)
    {
        if (clienteId <= 0 || !PaginacionValida(pagina, tamanoPagina))
        {
            return Fallar<List<TPago>>("Indique un identificador positivo y una paginación válida.", 400);
        }



        if (!await PuedeConsultarClienteAsync(clienteId, usuarioId, cancellationToken))
        {
            return Fallar<List<TPago>>("No tiene permiso para consultar estos datos.", 403);
        }

        var datos = await _unidadDeTrabajo.Repositorio<Pago>().Consultar()
            .Where(registro => registro.ClienteId == clienteId)
            .OrderByDescending(registro => registro.Id)
            .Skip((pagina - 1) * tamanoPagina)
            .Take(tamanoPagina)
            .Select(registro => new TPago
            {
                Id = registro.Id,
                ClienteId = registro.ClienteId,
                ReservacionId = registro.ReservacionId,
                PedidoId = registro.PedidoId,
                MontoTotal = registro.MontoTotal,
                TotalAbonado = registro.TotalAbonado,
                Saldo = registro.Saldo,
                EstadoPagoId = registro.EstadoPagoId,
                FacturaId = registro.FacturaId,
                FechaCreacion = registro.FechaCreacion,
                FechaActualizacion = registro.FechaActualizacion,
                RowVersion = registro.RowVersion
            })
            .ToListAsync(cancellationToken);

        return new Respuesta<List<TPago>>
        {
            Data = datos
        };
    }

    public async Task<Respuesta<TPago>> ObtenerAsync(
        int id,
        int usuarioId,
        CancellationToken cancellationToken = default)
    {
        if (id <= 0)
        {
            return Fallar<TPago>("El identificador debe ser positivo.", 400);
        }

        int? clienteId = await _unidadDeTrabajo.Repositorio<Pago>().Consultar()
            .Where(registro => registro.Id == id)
            .Select(registro => (int?)registro.ClienteId)
            .SingleOrDefaultAsync(cancellationToken);

        if (clienteId == null)
        {
            return Fallar<TPago>("No existe el registro solicitado.", 404);
        }

        if (!await PuedeConsultarClienteAsync(clienteId, usuarioId, cancellationToken))
        {
            return Fallar<TPago>("No tiene permiso para consultar estos datos.", 403);
        }

        var datos = await _unidadDeTrabajo.Repositorio<Pago>().Consultar()
            .Where(registro => registro.Id == id)
            .Select(registro => new TPago
            {
                Id = registro.Id,
                ClienteId = registro.ClienteId,
                ReservacionId = registro.ReservacionId,
                PedidoId = registro.PedidoId,
                MontoTotal = registro.MontoTotal,
                TotalAbonado = registro.TotalAbonado,
                Saldo = registro.Saldo,
                EstadoPagoId = registro.EstadoPagoId,
                FacturaId = registro.FacturaId,
                FechaCreacion = registro.FechaCreacion,
                FechaActualizacion = registro.FechaActualizacion,
                RowVersion = registro.RowVersion
            })
            .SingleOrDefaultAsync(cancellationToken);

        if (datos == null)
        {
            return Fallar<TPago>("No existe el registro solicitado.", 404);
        }

        return new Respuesta<TPago>
        {
            Data = datos
        };
    }


    public async Task<Respuesta<TDetalleCuenta>> ObtenerDetalleReservacionAsync(
        int reservacionId,
        int usuarioId,
        CancellationToken cancellationToken = default)
    {
        if (reservacionId <= 0)
        {
            return Fallar<TDetalleCuenta>("El identificador debe ser positivo.", 400);
        }

        var reservacion = await _unidadDeTrabajo.Repositorio<Reservacion>().Consultar()
            .Where(registro => registro.Id == reservacionId)
            .Select(registro => new
            {
                registro.Id,
                registro.Codigo,
                registro.ClienteId,
                registro.FechaInicio,
                registro.FechaFin,
                registro.Subtotal,
                registro.Descuento,
                registro.Impuestos,
                NombreDescuento = registro.DescuentoNavigation == null ? null : registro.DescuentoNavigation.Nombre,
                Habitaciones = registro.ReservacionHabitaciones
                    .OrderBy(habitacion => habitacion.Id)
                    .Select(habitacion => habitacion.Habitacion.Numero + " · " + habitacion.Habitacion.TipoHabitacion.Nombre)
                    .ToList()
            })
            .SingleOrDefaultAsync(cancellationToken);

        if (reservacion == null)
        {
            return Fallar<TDetalleCuenta>("No existe la reservación solicitada.", 404);
        }

        if (!await PuedeConsultarClienteAsync(reservacion.ClienteId, usuarioId, cancellationToken))
        {
            return Fallar<TDetalleCuenta>("No tiene permiso para consultar esta cuenta.", 403);
        }

        int noches = reservacion.FechaFin.DayNumber - reservacion.FechaInicio.DayNumber;
        var lineas = new List<TLineaCuenta>
        {
            new()
            {
                Tipo = "Hospedaje",
                Descripcion = $"Hospedaje: {noches} {(noches == 1 ? "noche" : "noches")}",
                Detalle = string.Join(", ", reservacion.Habitaciones)
                    + $" · {reservacion.FechaInicio:dd/MM/yyyy} al {reservacion.FechaFin:dd/MM/yyyy}",
                Monto = reservacion.Subtotal
            }
        };

        if (reservacion.Descuento > 0)
        {
            lineas.Add(new TLineaCuenta
            {
                Tipo = "Descuento",
                Descripcion = "Descuento del hospedaje",
                Detalle = reservacion.NombreDescuento,
                Monto = -reservacion.Descuento
            });
        }

        lineas.Add(new TLineaCuenta { Tipo = "Impuesto", Descripcion = "IVA del hospedaje", Monto = reservacion.Impuestos });

        var cargos = await _unidadDeTrabajo.Repositorio<CargoAdicional>().Consultar()
            .Where(cargo => cargo.ReservacionId == reservacionId)
            .OrderBy(cargo => cargo.Fecha)
            .Select(cargo => new { cargo.Concepto, cargo.Monto, cargo.Impuesto, cargo.Fecha })
            .ToListAsync(cancellationToken);
        lineas.AddRange(cargos.Select(cargo => new TLineaCuenta
        {
            Tipo = "Cargo",
            Descripcion = cargo.Concepto,
            Detalle = cargo.Impuesto > 0 ? $"Incluye IVA de {cargo.Impuesto.ToString("C2", System.Globalization.CultureInfo.GetCultureInfo("es-CR"))}" : null,
            Fecha = cargo.Fecha,
            Monto = cargo.Monto + cargo.Impuesto
        }));

        // igual que fn_TotalReservacion: solo los pedidos cargados a la habitación que no se cancelaron
        var pedidos = await _unidadDeTrabajo.Repositorio<PedidoRestaurante>().Consultar()
            .Where(pedido => pedido.ReservacionId == reservacionId && pedido.CargoAhabitacion
                && pedido.EstadoPedido.Nombre != "Cancelado")
            .OrderBy(pedido => pedido.FechaPedido)
            .Select(pedido => new
            {
                pedido.Id,
                pedido.Modalidad,
                pedido.FechaPedido,
                pedido.Total,
                Platillos = pedido.DetallePedidos
                    .OrderBy(detalle => detalle.Id)
                    .Select(detalle => detalle.Cantidad + " × " + detalle.Platillo.Nombre)
                    .ToList()
            })
            .ToListAsync(cancellationToken);
        lineas.AddRange(pedidos.Select(pedido => new TLineaCuenta
        {
            Tipo = "Restaurante",
            Descripcion = $"Restaurante: pedido #{pedido.Id} ({pedido.Modalidad})",
            Detalle = pedido.Platillos.Count > 0 ? string.Join(", ", pedido.Platillos) : null,
            Fecha = pedido.FechaPedido,
            Monto = pedido.Total
        }));

        var ajustes = await _unidadDeTrabajo.Repositorio<AjusteCuenta>().Consultar()
            .Where(ajuste => ajuste.ReservacionId == reservacionId)
            .OrderBy(ajuste => ajuste.Fecha)
            .Select(ajuste => new { ajuste.Motivo, ajuste.Monto, ajuste.Fecha })
            .ToListAsync(cancellationToken);
        lineas.AddRange(ajustes.Select(ajuste => new TLineaCuenta
        {
            Tipo = "Ajuste",
            Descripcion = ajuste.Monto < 0 ? "Ajuste a favor del huésped" : "Ajuste a la cuenta",
            Detalle = ajuste.Motivo,
            Fecha = ajuste.Fecha,
            Monto = ajuste.Monto
        }));

        var abonos = await _unidadDeTrabajo.Repositorio<Abono>().Consultar()
            .Where(abono => abono.Pago.ReservacionId == reservacionId && abono.Estado == "Confirmado")
            .OrderBy(abono => abono.FechaAbono)
            .Select(abono => new TAbonoCuenta
            {
                Fecha = abono.FechaAbono,
                Metodo = abono.MetodoPago.Nombre,
                Referencia = abono.Referencia,
                Monto = abono.Monto
            })
            .ToListAsync(cancellationToken);

        decimal total = lineas.Sum(linea => linea.Monto);
        decimal pagado = abonos.Sum(abono => abono.Monto);
        return new Respuesta<TDetalleCuenta>
        {
            Data = new TDetalleCuenta
            {
                ReservacionId = reservacion.Id,
                Codigo = reservacion.Codigo,
                Lineas = lineas,
                Abonos = abonos,
                Total = total,
                Pagado = pagado,
                Saldo = total - pagado
            }
        };
    }

    public async Task<Respuesta<TPago>> ObtenerPorOrigenAsync(
        int? reservacionId, int? pedidoId, int usuarioId, CancellationToken cancellationToken = default)
    {
        if (reservacionId.HasValue == pedidoId.HasValue || reservacionId <= 0 || pedidoId <= 0)
        {
            return Fallar<TPago>("Indique una reservación o un pedido válido.", 400);
        }
        var cuenta = await _unidadDeTrabajo.Repositorio<Pago>().Consultar()
            .Where(p => reservacionId.HasValue ? p.ReservacionId == reservacionId : p.PedidoId == pedidoId)
            .Select(p => new { p.Id, p.ClienteId })
            .SingleOrDefaultAsync(cancellationToken);
        if (cuenta == null)
        {
            return Fallar<TPago>("No encontramos la cuenta solicitada.", 404);
        }
        if (!await PuedeConsultarClienteAsync(cuenta.ClienteId, usuarioId, cancellationToken))
        {
            return Fallar<TPago>("No tiene permiso para consultar esta cuenta.", 403);
        }
        return await ObtenerAsync(cuenta.Id, usuarioId, cancellationToken);
    }

    private async Task<bool> PuedeConsultarClienteAsync(
        int? clienteId,
        int usuarioId,
        CancellationToken cancellationToken)
    {
        if (!await _autorizacion.UsuarioActivoAsync(usuarioId, cancellationToken))
        {
            return false;
        }

        if (await _autorizacion.TienePermisoAsync(usuarioId, "Pagos.Leer", cancellationToken))
        {
            return true;
        }

        if (clienteId == null)
        {
            return false;
        }

        return await _unidadDeTrabajo.Repositorio<Usuario>().Consultar()
            .AnyAsync(usuario => usuario.Id == usuarioId && usuario.ClienteId == clienteId, cancellationToken);
    }
}
