using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfacesAD;
using Hotel.Dominio.InterfazLN;
using Hotel.Utilitarios;
using Hotel.LogicaNegocio.Configuracion;

namespace Hotel.LogicaNegocio.Implementaciones;

public class PagoSimuladoLN : IPagoSimuladoLN
{
    private readonly IPagoSimuladoAD _pagos;
    private readonly ICorreoReservacionLN _correo;
    private readonly ICorreoFacturaLN _correoFactura;
    private readonly IAutorizacionLN _autorizacion;
    private readonly PagosSimuladosConfiguracion _configuracion;

    public PagoSimuladoLN(
        IPagoSimuladoAD pagos,
        ICorreoReservacionLN correo,
        ICorreoFacturaLN correoFactura,
        IAutorizacionLN autorizacion,
        PagosSimuladosConfiguracion configuracion)
    {
        _pagos = pagos;
        _correo = correo;
        _correoFactura = correoFactura;
        _autorizacion = autorizacion;
        _configuracion = configuracion;
    }

    public bool Habilitado => _configuracion.Habilitado;

    public async Task<Respuesta<TComprobantePagoSimulado>> PagarAnticipoAsync(
        TPagoSimulado datos,
        int usuarioId,
        CancellationToken cancellationToken = default)
    {
        if (!Habilitado)
        {
            return Rechazar("Los pagos desde la app están deshabilitados en este servidor.", 403);
        }

        if (datos == null || datos.ReservacionId <= 0 || datos.SolicitudId == Guid.Empty
            || datos.MontoEsperado <= 0 || datos.MontoEsperado > 99999999.99m
            || decimal.Round(datos.MontoEsperado, 2) != datos.MontoEsperado)
        {
            return Rechazar("Revise la reservación y el anticipo que vas a pagar.", 400);
        }

        if (!await _autorizacion.TienePermisoAsync(usuarioId, "Reservaciones.Propias", cancellationToken))
        {
            return Rechazar("No tiene permiso para pagar anticipos de huéspedes.", 403);
        }

        var resultado = await _pagos.PagarAnticipoAsync(datos, usuarioId, cancellationToken);
        if (resultado.Success && resultado.Data?.RecienRegistrado == true
            && resultado.Data.ConfirmoReservacion)
        {
            await _correo.EncolarAsync(datos.ReservacionId, usuarioId, true, cancellationToken);
        }
        return resultado;
    }

    public async Task<Respuesta<TComprobantePagoSimulado>> PagarSaldoAsync(
        TPagoSimulado datos, int usuarioId, CancellationToken cancellationToken = default)
    {
        var error = await ValidarPagoAsync(datos?.ReservacionId ?? 0, datos?.SolicitudId ?? Guid.Empty,
            datos?.MontoEsperado ?? 0, "Reservaciones.Propias", usuarioId, cancellationToken);
        if (error != null)
        {
            return error;
        }
        var resultado = await _pagos.PagarSaldoAsync(datos!, usuarioId, cancellationToken);
        if (resultado.Success && resultado.Data?.ConfirmoReservacion == true)
        {
            await _correo.EncolarAsync(datos!.ReservacionId, usuarioId, true, cancellationToken);
        }
        return resultado;
    }

    public async Task<Respuesta<TComprobantePagoSimulado>> PagarPedidoAsync(
        TPagoPedidoSimulado datos, int usuarioId, CancellationToken cancellationToken = default)
    {
        var error = await ValidarPagoAsync(datos?.PedidoId ?? 0, datos?.SolicitudId ?? Guid.Empty,
            datos?.MontoEsperado ?? 0, "Pedidos.Propios", usuarioId, cancellationToken);
        if (error != null)
        {
            return error;
        }
        var resultado = await _pagos.PagarPedidoAsync(datos!, usuarioId, cancellationToken);
        if (resultado.Success && resultado.Data?.RecienRegistrado == true && resultado.Data.FacturaId.HasValue)
        {
            await _correoFactura.EncolarAsync(resultado.Data.FacturaId.Value, usuarioId, cancellationToken);
        }
        return resultado;
    }

    private async Task<Respuesta<TComprobantePagoSimulado>?> ValidarPagoAsync(
        int id, Guid solicitudId, decimal montoEsperado, string permiso, int usuarioId,
        CancellationToken cancellationToken)
    {
        if (!Habilitado)
        {
            return Rechazar("Los pagos desde la app están deshabilitados en este servidor.", 403);
        }
        if (id <= 0 || solicitudId == Guid.Empty || montoEsperado <= 0 || montoEsperado > 99999999.99m
            || decimal.Round(montoEsperado, 2) != montoEsperado)
        {
            return Rechazar("Revise la cuenta y el monto que vas a pagar.", 400);
        }
        if (!await _autorizacion.TienePermisoAsync(usuarioId, permiso, cancellationToken))
        {
            return Rechazar("No tiene permiso para pagar esta cuenta desde la app.", 403);
        }
        return null;
    }

    private static Respuesta<TComprobantePagoSimulado> Rechazar(string mensaje, int estadoHttp)
    {
        return new Respuesta<TComprobantePagoSimulado>
        {
            Success = false,
            Error = mensaje,
            EstadoHttp = estadoHttp
        };
    }
}
