import { grupoPedido, grupoReservacion, nombresPlatillos, ordenarReservaciones, pasosPedido, textoHuespedes } from './huesped';
import { IReservacion } from './reservacion';

describe('modelo del huésped', () => {
  const hoy = '2026-12-04';
  const reservacion = (id: number, estadoReservacionId: number, fechaInicio: string, fechaFin: string) =>
    ({ id, estadoReservacionId, fechaInicio, fechaFin } as IReservacion);

  it('agrupa las reservaciones por estado y deja en anteriores las que ya pasaron', () => {
    expect(grupoReservacion(reservacion(1, 1, '2026-12-10', '2026-12-12'), hoy)).toBe('proximas');
    expect(grupoReservacion(reservacion(1, 2, '2026-12-01', '2026-12-04'), hoy)).toBe('proximas');
    expect(grupoReservacion(reservacion(1, 2, '2026-11-01', '2026-11-03'), hoy)).toBe('anteriores');
    expect(grupoReservacion(reservacion(1, 3, '2026-12-01', '2026-12-08'), hoy)).toBe('curso');
    expect(grupoReservacion(reservacion(1, 4, '2026-11-01', '2026-11-03'), hoy)).toBe('anteriores');
    expect(grupoReservacion(reservacion(1, 5, '2026-12-20', '2026-12-22'), hoy)).toBe('canceladas');
  });

  it('ordena las próximas de la más cercana y el resto de la más reciente', () => {
    const lista = [reservacion(1, 2, '2027-01-10', '2027-01-12'), reservacion(2, 2, '2026-12-20', '2026-12-22')];
    expect(ordenarReservaciones(lista, 'proximas').map(r => r.id)).toEqual([2, 1]);
    expect(ordenarReservaciones(lista, 'anteriores').map(r => r.id)).toEqual([1, 2]);
  });

  it('agrupa los pedidos y arma los pasos según dónde se sirven', () => {
    expect(grupoPedido({ estadoPedidoId: 3 })).toBe('activos');
    expect(grupoPedido({ estadoPedidoId: 6 })).toBe('entregados');
    expect(grupoPedido({ estadoPedidoId: 7 })).toBe('cancelados');
    expect(pasosPedido({ modalidad: 'Mesa' })).toEqual([1, 2, 3, 4, 6]);
    expect(pasosPedido({ modalidad: 'RoomService' })).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('describe la cantidad de huéspedes', () => {
    expect(textoHuespedes(1, 0)).toBe('1 adulto');
    expect(textoHuespedes(2, 1)).toBe('2 adultos · 1 niño');
  });

  it('toma los nombres de los platillos de la factura del pedido o de la estadía', () => {
    const detalles = [
      { id: 10, cantidad: 2, precioUnitario: 3500 },
      { id: 11, cantidad: 1, precioUnitario: 1800 },
      { id: 12, cantidad: 1, precioUnitario: 1800 }
    ];
    const propia = nombresPlatillos(5, detalles, [
      { tipoConcepto: 'Restaurante', descripcion: 'Casado', cantidad: 2, precioUnitario: 3500 },
      { tipoConcepto: 'Restaurante', descripcion: 'Café', cantidad: 1, precioUnitario: 1800 },
      { tipoConcepto: 'Restaurante', descripcion: 'Té', cantidad: 1, precioUnitario: 1800 }
    ], true);
    expect([...propia.values()]).toEqual(['Casado', 'Café', 'Té']);

    const estadia = nombresPlatillos(5, detalles, [
      { tipoConcepto: 'Hospedaje', descripcion: 'Hospedaje', cantidad: 2, precioUnitario: 3500 },
      { tipoConcepto: 'Restaurante', descripcion: 'Batido (pedido #9, Mesa)', cantidad: 1, precioUnitario: 1800 },
      { tipoConcepto: 'Restaurante', descripcion: 'Casado (pedido #5, RoomService)', cantidad: 2, precioUnitario: 3500 }
    ], false);
    expect(estadia.get(10)).toBe('Casado');
    expect(estadia.has(11)).toBeFalse();
  });
});
