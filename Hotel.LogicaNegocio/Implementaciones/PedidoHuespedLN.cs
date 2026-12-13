using Hotel.Dominio.Entidades;
using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfacesAD;
using Hotel.Dominio.InterfazLN;
using Hotel.Utilitarios;
using Microsoft.EntityFrameworkCore;

namespace Hotel.LogicaNegocio.Implementaciones;

public class PedidoHuespedLN : IPedidoHuespedLN
{
    private readonly IUnidadTrabajoEF _unidadDeTrabajo;
    private readonly IAutorizacionLN _autorizacion;
    private readonly IPedidoHuespedAD _pedidos;
    private readonly IPedidoRestauranteLN _consultaPedidos;

    public PedidoHuespedLN(
        IUnidadTrabajoEF unidadDeTrabajo,
        IAutorizacionLN autorizacion,
        IPedidoHuespedAD pedidos,
        IPedidoRestauranteLN consultaPedidos)
    {
        _unidadDeTrabajo = unidadDeTrabajo;
        _autorizacion = autorizacion;
        _pedidos = pedidos;
        _consultaPedidos = consultaPedidos;
    }

    public async Task<Respuesta<TPedidoRestaurante>> CrearAsync(
        TPedidoCarrito datos,
        int usuarioId,
        CancellationToken cancellationToken = default)
    {
        if (datos == null || datos.SolicitudId == Guid.Empty || datos.Platillos == null
            || datos.Platillos.Count is < 1 or > 50
            || datos.Platillos.Any(platillo => platillo == null || platillo.PlatilloId <= 0 || platillo.Cantidad is < 1 or > 20))
        {
            return Rechazar("El carrito debe tener entre 1 y 50 platillos, con cantidades de 1 a 20 y una solicitud válida.", 400);
        }
        if (datos.Platillos.Select(platillo => platillo.PlatilloId).Distinct().Count() != datos.Platillos.Count)
        {
            return Rechazar("Cada platillo debe aparecer una sola vez en el carrito.", 400);
        }
        if (datos.Modalidad is not ("Mesa" or "Piscina" or "RoomService")
            || datos.Instrucciones?.Trim().Length > 300 || datos.CodigoDescuento?.Trim().Length > 20)
        {
            return Rechazar("Revisá la modalidad, las instrucciones (máximo 300 caracteres) y el descuento.", 400);
        }
        if (!await _autorizacion.TienePermisoAsync(usuarioId, "Pedidos.Propios", cancellationToken))
        {
            return Rechazar("No tenés permiso para crear pedidos de huésped.", 403);
        }

        int? clienteId = await _unidadDeTrabajo.Repositorio<Usuario>().Consultar()
            .Where(usuario => usuario.Id == usuarioId && usuario.EstadoUsuario.PermiteAcceso
                && usuario.ClienteId != null && usuario.Cliente!.EstadoUsuario.PermiteAcceso)
            .Select(usuario => usuario.ClienteId).SingleOrDefaultAsync(cancellationToken);
        if (clienteId == null)
        {
            return Rechazar("Tu cuenta debe estar vinculada a un cliente activo.", 403);
        }

        var pedido = new TCrearPedido
        {
            ClienteId = clienteId.Value,
            EsperarTodoIncluido = datos.EsperarTodoIncluido,
            Modalidad = datos.Modalidad,
            CargarAHabitacion = datos.CargarAHabitacion,
            // SQL guarda la hora local del hotel. Costa Rica utiliza UTC-6.
            FechaHoraDeseada = datos.FechaHoraDeseada?.ToOffset(TimeSpan.FromHours(-6)).DateTime,
            Instrucciones = string.IsNullOrWhiteSpace(datos.Instrucciones) ? null : datos.Instrucciones.Trim(),
            CodigoDescuento = string.IsNullOrWhiteSpace(datos.CodigoDescuento) ? null : datos.CodigoDescuento.Trim().ToUpperInvariant()
        };
        var platillos = datos.Platillos.OrderBy(platillo => platillo.PlatilloId).ToList();
        var resultado = await _pedidos.CrearAsync(pedido, platillos, datos.SolicitudId, usuarioId, cancellationToken);
        if (!resultado.Success)
        {
            return Rechazar(resultado.Error, resultado.EstadoHttp);
        }

        return await _consultaPedidos.ObtenerAsync(resultado.Data, usuarioId, cancellationToken);
    }

    private static Respuesta<TPedidoRestaurante> Rechazar(string mensaje, int estadoHttp)
    {
        return new Respuesta<TPedidoRestaurante> { Success = false, Error = mensaje, EstadoHttp = estadoHttp };
    }
}
