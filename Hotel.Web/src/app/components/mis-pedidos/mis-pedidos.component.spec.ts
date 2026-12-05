import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { IFactura } from '../../modelo/finanzas';
import { IPedido } from '../../modelo/restaurante';
import { AutenticacionService } from '../../services/autenticacion.service';
import { FinanzasService } from '../../services/finanzas.service';
import { ReservacionService } from '../../services/reservacion.service';
import { RestauranteService } from '../../services/restaurante.service';
import { MisPedidosComponent } from './mis-pedidos.component';

describe('MisPedidosComponent', () => {
  let componente: MisPedidosComponent;
  let restaurante: jasmine.SpyObj<RestauranteService>;
  let finanzas: jasmine.SpyObj<FinanzasService>;

  const pedido = (id: number, estadoPedidoId: number, extra: Partial<IPedido> = {}): IPedido => ({
    id, clienteId: 1, reservacionId: null, habitacionId: null, modalidad: 'Mesa', cargoAhabitacion: false, estadoPedidoId,
    descuentoId: null, fechaPedido: `2026-12-0${id}T12:00:00`, fechaHoraDeseada: null, instrucciones: null,
    subtotal: 7000, descuento: 0, recargo: 0, impuestos: 910, total: 7910, usuarioId: null, rowVersion: 'AA==', ...extra
  });

  const factura = (id: number, pedidoId: number | null, reservacionId: number | null = null): IFactura => ({
    id, numeroFactura: `F-${id}`, clienteId: 1, reservacionId, pedidoId, subtotal: 0, descuento: 0, impuestos: 0, total: 0,
    totalPagado: 0, fechaEmision: '2026-12-04T13:00:00', usuarioId: null
  });

  let pedidos: IPedido[];

  function crear(clienteId: number | null = 1): void {
    pedidos = [
      pedido(1, 6),
      pedido(2, 7),
      pedido(3, 1, { modalidad: 'RoomService', cargoAhabitacion: true, reservacionId: 9, recargo: 700 }),
      pedido(4, 3)
    ];
    restaurante = jasmine.createSpyObj<RestauranteService>('RestauranteService',
      ['listarPedidosCliente', 'obtenerPedido', 'listarDetalles', 'listarHistorial', 'cambiarEstado']);
    finanzas = jasmine.createSpyObj<FinanzasService>('FinanzasService', ['listarFacturasCliente', 'listarDetallesFactura']);
    const reservaciones = jasmine.createSpyObj<ReservacionService>('ReservacionService', ['listarTodas']);
    restaurante.listarPedidosCliente.and.callFake(() => of(pedidos));
    restaurante.obtenerPedido.and.callFake(id => of(pedidos.find(p => p.id === id)!));
    restaurante.listarDetalles.and.returnValue(of([{ id: 20, pedidoId: 1, platilloId: 4, cantidad: 2, precioUnitario: 3500, subtotal: 7000 }]));
    restaurante.listarHistorial.and.returnValue(of([
      { id: 1, pedidoId: 1, estadoPedidoId: 1, usuarioId: null, fecha: '2026-12-01T12:00:00' },
      { id: 2, pedidoId: 1, estadoPedidoId: 2, usuarioId: 2, fecha: '2026-12-01T12:05:00' },
      { id: 3, pedidoId: 1, estadoPedidoId: 3, usuarioId: 2, fecha: '2026-12-01T12:10:00' }
    ]));
    finanzas.listarFacturasCliente.and.returnValue(of([factura(50, 1)]));
    finanzas.listarDetallesFactura.and.returnValue(of([
      { id: 1, facturaId: 50, tipoConcepto: 'Restaurante', descripcion: 'Casado', cantidad: 2, precioUnitario: 3500, subtotal: 7000 }
    ]));
    reservaciones.listarTodas.and.returnValue(of([{ id: 9, codigo: 'HOT-9' } as never]));

    TestBed.configureTestingModule({
      providers: [
        { provide: RestauranteService, useValue: restaurante },
        { provide: FinanzasService, useValue: finanzas },
        { provide: ReservacionService, useValue: reservaciones },
        {
          provide: AutenticacionService,
          useValue: { usuario: () => ({ clienteId }), tienePermiso: (permiso: string) => permiso === 'Reservaciones.Propias' }
        }
      ]
    });
    componente = TestBed.runInInjectionContext(() => new MisPedidosComponent());
    componente.ngOnInit();
  }

  it('sin cliente vinculado no consulta nada', () => {
    crear(null);
    expect(restaurante.listarPedidosCliente).not.toHaveBeenCalled();
  });

  it('ordena del más reciente, agrupa y explica cómo se paga', () => {
    crear();
    expect(componente.visibles.map(p => p.id)).toEqual([4, 3]);
    expect(componente.contarGrupo('entregados')).toBe(1);
    expect(componente.contarGrupo('cancelados')).toBe(1);
    expect(componente.textoPago(pedidos[0])).toBe('Pagado');
    expect(componente.textoPago(pedidos[1])).toBe('Sin cobro');
    expect(componente.textoPago(pedidos[2])).toBe('Cargado a tu habitación');
    expect(componente.textoPago(pedidos[3])).toBe('Se paga al recibirlo');
    expect(componente.codigoReservacion(pedidos[2])).toBe('HOT-9');
  });

  it('muestra el seguimiento y los nombres de la factura', () => {
    crear();
    componente.seleccionar(1);
    expect(componente.lineas[0].nombre).toBe('Casado');
    expect(componente.pasos.map(p => p.estado)).toEqual(['hecho', 'hecho', 'hecho', 'hecho', 'hecho']);
    expect(componente.cancelable).toBeFalse();

    componente.seleccionar(4);
    expect(componente.pasos.map(p => p.estado)).toEqual(['hecho', 'hecho', 'actual', 'pendiente', 'pendiente']);
    expect(componente.pasos[2].fecha).toBe('2026-12-01T12:10:00');
  });

  it('marca en gris lo que alcanzó un pedido cancelado', () => {
    crear();
    componente.seleccionar(2);
    expect(componente.pasos.map(p => p.estado)).toEqual(['hecho', 'hecho', 'hecho', 'pendiente', 'pendiente']);
  });

  it('pide confirmación y cancela un pedido pendiente', () => {
    crear();
    restaurante.cambiarEstado.and.callFake(() => {
      pedidos = pedidos.map(p => p.id === 3 ? { ...p, estadoPedidoId: 7 } : p);
      return of(true);
    });
    componente.seleccionar(3);
    expect(componente.pasos.length).toBe(6);
    expect(componente.cancelable).toBeTrue();
    componente.pedirCancelacion();
    expect(componente.confirmandoCancelacion).toBeTrue();
    componente.cancelar();
    expect(restaurante.cambiarEstado).toHaveBeenCalledWith(3, 7);
    expect(componente.grupo).toBe('cancelados');
    expect(componente.seleccionado?.estadoPedidoId).toBe(7);
    expect(componente.mensaje).toContain('#3');
  });

  it('explica cuando la cocina ya empezó', () => {
    crear();
    restaurante.cambiarEstado.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409 })));
    componente.seleccionar(3);
    componente.pedirCancelacion();
    componente.cancelar();
    expect(componente.error).toContain('ya empezó');
    expect(componente.confirmandoCancelacion).toBeFalse();
  });
});
