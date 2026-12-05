import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { IFactura, IPago } from '../../modelo/finanzas';
import { ICliente } from '../../modelo/cliente';
import { IHabitacion } from '../../modelo/habitacion';
import { IPedido, IPlatillo } from '../../modelo/restaurante';
import { AutenticacionService } from '../../services/autenticacion.service';
import { ClienteService } from '../../services/cliente.service';
import { FinanzasService } from '../../services/finanzas.service';
import { HabitacionService } from '../../services/habitacion.service';
import { RestauranteService } from '../../services/restaurante.service';
import { COLUMNAS_COCINA, PedidosComponent } from './pedidos.component';

describe('PedidosComponent', () => {
  let componente: PedidosComponent;
  let restaurante: jasmine.SpyObj<RestauranteService>;
  let finanzas: jasmine.SpyObj<FinanzasService>;
  let base: Map<number, IPedido>;

  const pedido = (id: number, estadoPedidoId: number, extra: Partial<IPedido> = {}): IPedido => ({
    id, clienteId: 8, reservacionId: null, habitacionId: null, modalidad: 'Mesa', cargoAhabitacion: false, estadoPedidoId,
    descuentoId: null, fechaPedido: '2026-12-04T12:00:00', fechaHoraDeseada: null, instrucciones: null,
    subtotal: 10000, descuento: 0, recargo: 0, impuestos: 1600, total: 11600, usuarioId: 1, rowVersion: '', ...extra
  });

  function crear(permisos = ['Pedidos.Gestionar', 'Pedidos.Crear', 'Pagos.Registrar', 'Pagos.Leer', 'Clientes.Leer']): void {
    base = new Map([
      [1, pedido(1, 6)],
      [2, pedido(2, 2)],
      [3, pedido(3, 4, { modalidad: 'RoomService', habitacionId: 4, cargoAhabitacion: true })],
      [4, pedido(4, 7)],
      [5, pedido(5, 1)]
    ]);
    restaurante = jasmine.createSpyObj<RestauranteService>('RestauranteService', [
      'obtenerPedido', 'listarPlatillos', 'listarDetalles', 'listarHistorial', 'cambiarEstado', 'pagarPedido'
    ]);
    restaurante.obtenerPedido.and.callFake(id => base.has(id) ? of(base.get(id)!) : throwError(() => new HttpErrorResponse({ status: 404 })));
    restaurante.listarPlatillos.and.returnValue(of([{ id: 1, nombre: 'Casado', tiempoPreparacion: 20 } as IPlatillo]));
    restaurante.listarDetalles.and.callFake(id => of([{ id: id * 10, pedidoId: id, platilloId: 1, cantidad: 2, precioUnitario: 5000, subtotal: 10000 }]));
    restaurante.listarHistorial.and.returnValue(of([
      { id: 2, pedidoId: 2, estadoPedidoId: 2, usuarioId: 1, fecha: '2026-12-04T12:01:00' },
      { id: 1, pedidoId: 2, estadoPedidoId: 1, usuarioId: 1, fecha: '2026-12-04T12:00:00' }
    ]));
    restaurante.cambiarEstado.and.callFake((id, estado) => {
      base.set(id, { ...base.get(id)!, estadoPedidoId: estado });
      return of(true);
    });
    restaurante.pagarPedido.and.returnValue(of({ id: 9, numeroFactura: 'FAC-9' } as IFactura));
    finanzas = jasmine.createSpyObj<FinanzasService>('FinanzasService', ['listarPagosCliente']);
    finanzas.listarPagosCliente.and.returnValue(of([{ id: 3, pedidoId: 2, facturaId: null } as unknown as IPago]));
    const clientes = jasmine.createSpyObj<ClienteService>('ClienteService', ['obtener']);
    clientes.obtener.and.returnValue(of({ id: 8, nombres: 'Ana', apellidos: 'Mora' } as ICliente));
    const habitaciones = jasmine.createSpyObj<HabitacionService>('HabitacionService', ['obtener']);
    habitaciones.obtener.and.returnValue(of({ id: 4, numero: '201' } as IHabitacion));

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: RestauranteService, useValue: restaurante },
        { provide: FinanzasService, useValue: finanzas },
        { provide: ClienteService, useValue: clientes },
        { provide: HabitacionService, useValue: habitaciones },
        { provide: AutenticacionService, useValue: { tienePermiso: (permiso: string) => permisos.includes(permiso) } }
      ]
    });
    componente = TestBed.runInInjectionContext(() => new PedidosComponent());
    componente.reloj = () => new Date('2026-12-04T12:30:00');
    componente.cargar();
  }

  it('encuentra los pedidos recorriendo los números hasta un lote vacío', () => {
    crear();
    expect(componente.pedidos.length).toBe(5);
    expect(restaurante.obtenerPedido).toHaveBeenCalledWith(20);
    expect(restaurante.obtenerPedido).not.toHaveBeenCalledWith(21);
    expect(componente.contar('activos')).toBe(3);
    expect(componente.contar('entregados')).toBe(1);
    expect(componente.contar('cancelados')).toBe(1);
  });

  it('reparte los pedidos activos en las columnas de la cocina, el más antiguo primero', () => {
    crear();
    expect(componente.pedidosDe(COLUMNAS_COCINA[0]).map(p => p.id)).toEqual([2, 5]);
    expect(componente.pedidosDe(COLUMNAS_COCINA[2]).map(p => p.id)).toEqual([3]);
    expect(componente.destino(base.get(3)!)).toBe('Room service · Hab. 201');
    expect(componente.nombreCliente(8)).toBe('Ana Mora');
    expect(componente.lineas(base.get(2)!).length).toBe(1);
  });

  it('marca como demorado lo que lleva más del doble del tiempo de preparación', () => {
    crear();
    expect(componente.textoEspera(base.get(2)!)).toBe('Hace 30 min');
    expect(componente.demorado(base.get(2)!)).toBeFalse();
    componente.reloj = () => new Date('2026-12-04T12:41:00');
    expect(componente.demorado(base.get(2)!)).toBeTrue();
  });

  it('avanza un pedido al siguiente estado', () => {
    crear();
    expect(componente.textoAccion(base.get(3)!)).toBe('Enviar');
    componente.avanzar(base.get(2)!);
    expect(restaurante.cambiarEstado).toHaveBeenCalledWith(2, 3);
    expect(componente.pedidosDe(COLUMNAS_COCINA[1]).map(p => p.id)).toEqual([2]);
    expect(componente.mensaje).toContain('En preparación');
  });

  it('cancela solo los pedidos modificables y tras confirmar', () => {
    crear();
    componente.prepararCancelacion(base.get(3)!);
    expect(componente.cancelando).toBeNull();
    componente.prepararCancelacion(base.get(5)!);
    componente.confirmarCancelacion();
    expect(restaurante.cambiarEstado).toHaveBeenCalledWith(5, 7);
    expect(componente.cancelando).toBeNull();
    expect(componente.contar('cancelados')).toBe(2);
  });

  it('explica cuando otra persona ya cambió el pedido', () => {
    crear();
    restaurante.cambiarEstado.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 400, error: { error: 'La operación no cumple las reglas del restaurante.' }
    })));
    componente.avanzar(base.get(2)!);
    expect(componente.error).toContain('Actualizá el tablero');
  });

  it('muestra el detalle y cobra un pedido de pago directo', () => {
    crear();
    componente.verDetalle(base.get(2)!);
    expect(componente.historial.map(h => h.estadoPedidoId)).toEqual([1, 2]);
    expect(componente.pago?.id).toBe(3);
    expect(componente.cobrable).toBeTrue();
    componente.cobrar();
    expect(restaurante.pagarPedido).toHaveBeenCalledWith({ pedidoId: 2, metodoPagoId: 1, referencia: null, ultimosDigitos: null });
    expect(componente.factura?.numeroFactura).toBe('FAC-9');
    expect(componente.cobrable).toBeFalse();
  });

  it('un pedido cargado a la habitación no se cobra aquí', () => {
    crear();
    componente.verDetalle(base.get(3)!);
    expect(finanzas.listarPagosCliente).not.toHaveBeenCalled();
    expect(componente.cobrable).toBeFalse();
  });

  it('abre un pedido por número aunque no esté en la lista', () => {
    crear();
    base.set(30, pedido(30, 6));
    componente.formularioBusqueda.setValue({ numero: 30 });
    componente.buscarNumero();
    expect(componente.seleccionado?.id).toBe(30);
    componente.formularioBusqueda.setValue({ numero: 99 });
    componente.buscarNumero();
    expect(componente.error).toBe('No existe el pedido #99.');
  });

  it('sin permiso de clientes no consulta nombres', () => {
    crear(['Pedidos.Gestionar']);
    expect(componente.nombreCliente(8)).toBe('Cliente #8');
    expect(componente.puedeCrear).toBeFalse();
  });
});
