using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfacesAD;
using Hotel.Dominio.InterfazLN;
using Hotel.Utilitarios;
using Hotel.LogicaNegocio.Configuracion;

namespace Hotel.LogicaNegocio.Implementaciones;

public class PagoSimuladoLN : IPagoSimuladoLN
{
    private readonly IPagoSimuladoAD _pagos;
    private readonly IAutorizacionLN _autorizacion;
    private readonly PagosSimuladosConfiguracion _configuracion;

    public PagoSimuladoLN(
        IPagoSimuladoAD pagos,
        IAutorizacionLN autorizacion,
        PagosSimuladosConfiguracion configuracion)
    {
        _pagos = pagos;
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
            return Rechazar("Los pagos simulados están deshabilitados en este servidor.", 403);
        }

        if (datos == null || datos.ReservacionId <= 0 || datos.SolicitudId == Guid.Empty
            || datos.MontoEsperado <= 0 || datos.MontoEsperado > 99999999.99m
            || decimal.Round(datos.MontoEsperado, 2) != datos.MontoEsperado)
        {
            return Rechazar("Revisá la reservación y el anticipo que vas a simular.", 400);
        }

        if (!await _autorizacion.TienePermisoAsync(usuarioId, "Reservaciones.Propias", cancellationToken))
        {
            return Rechazar("No tenés permiso para pagar anticipos de huéspedes.", 403);
        }

        return await _pagos.PagarAnticipoAsync(datos, usuarioId, cancellationToken);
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
