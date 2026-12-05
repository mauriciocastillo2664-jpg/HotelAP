import { accionSiguienteEstado, claseEstadoPedido, estimarTotales, nombreEstadoPedido, nombreModalidad, siguienteEstadoPedido } from './restaurante';

describe('modelo restaurante', () => {
  it('siguienteEstadoPedido avanza por la cocina y los pedidos de mesa no pasan por En camino', () => {
    expect(siguienteEstadoPedido({ estadoPedidoId: 1, modalidad: 'Mesa' })).toBe(2);
    expect(siguienteEstadoPedido({ estadoPedidoId: 2, modalidad: 'Mesa' })).toBe(3);
    expect(siguienteEstadoPedido({ estadoPedidoId: 3, modalidad: 'Mesa' })).toBe(4);
    expect(siguienteEstadoPedido({ estadoPedidoId: 4, modalidad: 'Mesa' })).toBe(6);
    expect(siguienteEstadoPedido({ estadoPedidoId: 4, modalidad: 'RoomService' })).toBe(5);
    expect(siguienteEstadoPedido({ estadoPedidoId: 4, modalidad: 'Piscina' })).toBe(5);
    expect(siguienteEstadoPedido({ estadoPedidoId: 5, modalidad: 'Piscina' })).toBe(6);
    expect(siguienteEstadoPedido({ estadoPedidoId: 6, modalidad: 'Mesa' })).toBeNull();
    expect(siguienteEstadoPedido({ estadoPedidoId: 7, modalidad: 'Mesa' })).toBeNull();
  });

  it('nombres, clases y acciones de los estados', () => {
    expect(nombreEstadoPedido(3)).toBe('En preparación');
    expect(nombreEstadoPedido(99)).toBe('Estado #99');
    expect(claseEstadoPedido(7)).toContain('estado-cancelada');
    expect(claseEstadoPedido(6)).toContain('estado-cerrada');
    expect(accionSiguienteEstado(4)).toBe('Marcar listo');
    expect(nombreModalidad('RoomService')).toBe('Room service');
  });

  it('estimarTotales suma el recargo de room service antes del IVA', () => {
    expect(estimarTotales(10000, 'Mesa', 16)).toEqual({ subtotal: 10000, recargo: 0, impuestos: 1600, total: 11600 });
    expect(estimarTotales(10000, 'RoomService', 16)).toEqual({ subtotal: 10000, recargo: 1000, impuestos: 1760, total: 12760 });
  });
});
