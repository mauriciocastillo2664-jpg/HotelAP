import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { IFactura } from '../../modelo/finanzas';
import { IPedido } from '../../modelo/restaurante';
import { RestauranteService } from '../../services/restaurante.service';
import { PedidosPorCobrarComponent } from './pedidos-por-cobrar.component';

describe('PedidosPorCobrarComponent', () => {
  let componente: PedidosPorCobrarComponent;
  let restaurante: jasmine.SpyObj<RestauranteService>;

  const pedido = (id: number): IPedido => ({
    id, clienteId: 3, clienteNombre: 'Ana Mora', reservacionId: null, habitacionId: null, modalidad: 'Mesa',
    cargoAhabitacion: false, estadoPedidoId: 6, descuentoId: null, fechaPedido: '2026-12-14T12:00:00', fechaHoraDeseada: null,
    instrucciones: 'Mesa: Terraza 2', subtotal: 1800, descuento: 0, recargo: 0, impuestos: 288, total: 2088, usuarioId: null, rowVersion: 'AA=='
  });

  beforeEach(() => {
    restaurante = jasmine.createSpyObj<RestauranteService>('RestauranteService', ['listarPedidosPorCobrar', 'pagarPedido']);
    restaurante.listarPedidosPorCobrar.and.returnValue(of([pedido(5), pedido(6)]));
    TestBed.configureTestingModule({ providers: [{ provide: RestauranteService, useValue: restaurante }] });
    componente = TestBed.runInInjectionContext(() => new PedidosPorCobrarComponent());
    componente.ngOnInit();
  });

  it('lista los pedidos que el cliente eligió pagar en el hotel', () => {
    expect(restaurante.listarPedidosPorCobrar).toHaveBeenCalledTimes(1);
    expect(componente.pedidos.map(p => p.id)).toEqual([5, 6]);
  });

  it('cobra en efectivo sin referencia y quita el pedido de la lista', () => {
    restaurante.pagarPedido.and.returnValue(of({ id: 9, numeroFactura: 'FAC-2026-000009' } as IFactura));
    componente.seleccionar(componente.pedidos[0]);
    componente.cobrar();
    expect(restaurante.pagarPedido).toHaveBeenCalledWith({ pedidoId: 5, metodoPagoId: 1, referencia: null, ultimosDigitos: null });
    expect(componente.pedidos.map(p => p.id)).toEqual([6]);
    expect(componente.seleccionado).toBeNull();
    expect(componente.mensaje).toContain('FAC-2026-000009');
  });

  it('pide la referencia cuando el pago es con tarjeta', () => {
    componente.seleccionar(componente.pedidos[0]);
    componente.formulario.controls.metodoPagoId.setValue(2);
    componente.cobrar();
    expect(restaurante.pagarPedido).not.toHaveBeenCalled();
    expect(componente.errorCobro).toBe('Revise los datos del pago.');
  });

  it('avisa si el pedido ya fue pagado', () => {
    restaurante.pagarPedido.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409 })));
    componente.seleccionar(componente.pedidos[1]);
    componente.cobrar();
    expect(componente.errorCobro).toBe('El pedido ya fue pagado o ya existe un pago con esa referencia.');
    expect(componente.pedidos.length).toBe(2);
  });
});
