using AutoMapper;
using Hotel.Dominio.Entidades;
using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfacesAD;
using Hotel.Dominio.InterfazLN;
using Hotel.Utilitarios;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Hotel.LogicaNegocio.Implementaciones;

public class MenuHuespedLN : BaseLN<MenuHuespedLN>, IMenuHuespedLN
{
    private readonly IAutorizacionLN _autorizacion;

    public MenuHuespedLN(
        IUnidadTrabajoEF unidadDeTrabajo,
        IMapper mapper,
        ILogger<MenuHuespedLN> logger,
        IAutorizacionLN autorizacion)
        : base(unidadDeTrabajo, logger, mapper)
    {
        _autorizacion = autorizacion;
    }

    public async Task<Respuesta<List<TPlatilloMenu>>> ListarAsync(
        int usuarioId,
        int pagina = 1,
        int tamanoPagina = 20,
        CancellationToken cancellationToken = default)
    {
        if (!PaginacionValida(pagina, tamanoPagina))
        {
            return Fallar<List<TPlatilloMenu>>("Indique una página positiva y un tamaño entre 1 y 100.", 400);
        }

        bool puedeConsultar = await _autorizacion.TienePermisoAsync(
            usuarioId, "Pedidos.Propios", cancellationToken);

        bool tieneCliente = await _unidadDeTrabajo.Repositorio<Usuario>().Consultar()
            .AnyAsync(usuario => usuario.Id == usuarioId && usuario.ClienteId != null,
                cancellationToken);

        if (!puedeConsultar || !tieneCliente)
        {
            return Fallar<List<TPlatilloMenu>>("No tiene acceso al menú de huéspedes.", 403);
        }

        var platillos = await _unidadDeTrabajo.Repositorio<Platillo>().Consultar()
            .Where(platillo => platillo.Activo && platillo.Disponible && platillo.Categoria.Activo)
            .OrderBy(platillo => platillo.Categoria.Nombre)
            .ThenBy(platillo => platillo.Nombre)
            .ThenBy(platillo => platillo.Id)
            .Skip((pagina - 1) * tamanoPagina)
            .Take(tamanoPagina)
            .Select(platillo => new TPlatilloMenu
            {
                Id = platillo.Id,
                Categoria = platillo.Categoria.Nombre,
                Nombre = platillo.Nombre,
                Descripcion = platillo.Descripcion,
                Precio = platillo.Precio,
                TiempoPreparacion = platillo.TiempoPreparacion,
                ImagenUrl = platillo.ImagenUrl
            })
            .ToListAsync(cancellationToken);

        return new Respuesta<List<TPlatilloMenu>>
        {
            Data = platillos
        };
    }
}
