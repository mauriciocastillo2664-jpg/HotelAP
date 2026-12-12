import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { ICliente } from '../../modelo/cliente';
import { IFactura } from '../../modelo/finanzas';
import { IPedido, IPlatillo } from '../../modelo/restaurante';
import { IHabitacion } from '../../modelo/habitacion';
import { IReservacion, IReservacionHabitacion } from '../../modelo/reservacion';
import { AutenticacionService } from '../../services/autenticacion.service';
import { ClienteService } from '../../services/cliente.service';
import { HabitacionService } from '../../services/habitacion.service';
import { ReservacionService } from '../../services/reservacion.service';
import { RestauranteService } from '../../services/restaurante.service';
import { CrearPedidoComponent } from './crear-pedido.component';

describe('CrearPedidoComponent', () => {
  let componente: CrearPedidoComponent;
  let restaurante: jasmine.SpyObj<RestauranteService>;

  const platillo = (id: number, precio: number, extra: Partial<IPlatillo> = {}): IPlatillo => ({
    id, nombre: `Platillo ${id}`, categoriaId: 1, descripcion: null, precio, imagenUrl: null, tiempoPreparacion: 10 * id,
    esBebida: false, disponible: true, activo: true, ...extra
  });
  const pedido = { id: 40, clienteId: 8, modalidad: 'Mesa', estadoPedidoId: 2, cargoAhabitacion: false, total: 11600 } as IPedido;
  const cliente = { id: 8, nombres: 'Ana', apellidos: 'Mora' } as ICliente;

  function crear(permisos = ['Clientes.Leer', 'Reservaciones.Leer', 'Pagos.Registrar']): void {
    restaurante = jasmine.createSpyObj<RestauranteService>('RestauranteService', [
      'listarCategorias', 'listarPlatillos', 'crearPedido', 'agregarPlatillo', 'cambiarEstado', 'obtenerPedido', 'listarDetalles', 'pagarPedido'
    ]);
    restaurante.listarCategorias.and.returnValue(of([{ id: 1, nombre: 'Platos', activo: true }]));
    restaurante.listarPlatillos.and.returnValue(of([platillo(1, 4000), platillo(2, 2000), platillo(3, 1000, { disponible: false })]));
    restaurante.crearPedido.and.returnValue(of({ ...pedido, estadoPedidoId: 1 }));
    restaurante.agregarPlatillo.and.returnValue(of(true));
    restaurante.cambiarEstado.and.returnValue(of(true));
    restaurante.obtenerPedido.and.returnValue(of(pedido));
    restaurante.listarDetalles.and.returnValue(of([]));
    restaurante.pagarPedido.and.returnValue(of({ id: 3, numeroFactura: 'FAC-1' } as IFactura));

    const reservaciones = jasmine.createSpyObj<ReservacionService>('ReservacionService', ['listarTodas', 'listarHabitaciones']);
    reservaciones.listarTodas.and.returnValue(of([
      { id: 5, clienteId: 9, codigo: 'HOT-5', estadoReservacionId: 3 } as IReservacion,
      { id: 6, clienteId: 8, codigo: 'HOT-6', estadoReservacionId: 2 } as IReservacion
    ]));
    reservaciones.listarHabitaciones.and.returnValue(of([{ habitacionId: 4 } as IReservacionHabitacion]));
    const habitaciones = jasmine.createSpyObj<HabitacionService>('HabitacionService', ['obtener']);
    habitaciones.obtener.and.returnValue(of({ id: 4, numero: '201' } as IHabitacion));
    const clientes = jasmine.createSpyObj<ClienteService>('ClienteService', ['obtener', 'buscar']);
    clientes.obtener.and.returnValue(of({ id: 9, nombres: 'Luis', apellidos: 'Soto' } as ICliente));
    clientes.buscar.and.returnValue(of([cliente]));

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: RestauranteService, useValue: restaurante },
        { provide: ReservacionService, useValue: reservaciones },
        { provide: HabitacionService, useValue: habitaciones },
        { provide: ClienteService, useValue: clientes },
        { provide: AutenticacionService, useValue: { tienePermiso: (permiso: string) => permisos.includes(permiso) } }
      ]
    });
    componente = TestBed.runInInjectionContext(() => new CrearPedidoComponent());
    componente.ngOnInit();
  }

  it('lista los huéspedes en casa con su habitación', () => {
    crear();
    expect(componente.huespedes.length).toBe(1);
    expect(componente.huespedes[0]).toEqual(jasmine.objectContaining({ clienteId: 9, habitacion: '201', codigo: 'HOT-5' }));
  });

  it('elegir un huésped en casa propone room service', () => {
    crear();
    componente.elegirHuesped(componente.huespedes[0]);
    expect(componente.clienteId).toBe(9);
    expect(componente.modalidad).toBe('RoomService');
    expect(componente.estadia?.reservacionId).toBe(5);
  });

  it('el pedido de un huésped hospedado siempre se carga a su habitación', () => {
    crear();
    componente.elegirHuesped(componente.huespedes[0]);
    componente.formulario.controls.modalidad.setValue('Mesa');
    componente.agregar(componente.platillos[0]);
    componente.enviar();
    expect(restaurante.crearPedido).toHaveBeenCalledWith(jasmine.objectContaining({ clienteId: 9, cargarAHabitacion: true }));
  });

  it('si el cliente no está hospedado hay que cobrar antes de tomar otro pedido', () => {
    crear();
    componente.buscarClientes();
    componente.formularioBusqueda.setValue({ texto: 'Ana' });
    componente.buscarClientes();
    componente.elegirCliente(componente.resultados[0]);
    componente.agregar(componente.platillos[0]);
    componente.enviar();
    expect(componente.faltaCobro).toBeTrue();
    componente.nuevoPedido();
    expect(componente.pedido).not.toBeNull();
    componente.cobrar();
    expect(restaurante.pagarPedido).toHaveBeenCalled();
    expect(componente.faltaCobro).toBeFalse();
    componente.nuevoPedido();
    expect(componente.pedido).toBeNull();
  });

  it('arma el carrito, no agrega agotados y estima los totales', () => {
    crear();
    const [primero, segundo, agotado] = componente.platillos;
    componente.agregar(primero);
    componente.agregar(primero);
    componente.agregar(segundo);
    componente.agregar(agotado);
    expect(componente.cantidadArticulos).toBe(3);
    expect(componente.estimado.total).toBe(11600);
    componente.cambiarCantidad(componente.carrito[1], -1);
    expect(componente.carrito.length).toBe(1);
  });

  it('envía el pedido de recepción: lo crea, agrega cada platillo y lo deja pendiente para la cocina', () => {
    crear();
    componente.buscarClientes();
    componente.formularioBusqueda.setValue({ texto: 'Ana' });
    componente.buscarClientes();
    componente.elegirCliente(componente.resultados[0]);
    componente.formulario.patchValue({ instrucciones: ' Sin cebolla ', codigoDescuento: ' promo10 ' });
    componente.agregar(componente.platillos[0]);
    componente.agregar(componente.platillos[1]);
    componente.enviar();
    expect(restaurante.crearPedido).toHaveBeenCalledWith({
      clienteId: 8, modalidad: 'Mesa', cargarAHabitacion: false, fechaHoraDeseada: null,
      instrucciones: 'Sin cebolla', codigoDescuento: 'PROMO10'
    });
    expect(restaurante.agregarPlatillo.calls.allArgs()).toEqual([[40, 1, 1], [40, 2, 1]]);
    expect(restaurante.cambiarEstado).not.toHaveBeenCalled();
    expect(componente.enviado).toBeTrue();
    expect(componente.carrito.length).toBe(0);
  });

  it('quien maneja la cocina confirma el pedido al enviarlo', () => {
    crear(['Clientes.Leer', 'Pedidos.Gestionar']);
    componente.buscarClientes();
    componente.formularioBusqueda.setValue({ texto: 'Ana' });
    componente.buscarClientes();
    componente.elegirCliente(componente.resultados[0]);
    componente.agregar(componente.platillos[0]);
    componente.enviar();
    expect(restaurante.cambiarEstado).toHaveBeenCalledWith(40, 2);
    expect(componente.pedido?.estadoPedidoId).toBe(2);
  });

  it('no envía room service si el cliente no tiene estadía en curso', () => {
    crear();
    componente.elegirCliente(cliente);
    componente.formulario.controls.modalidad.setValue('RoomService');
    componente.agregar(componente.platillos[0]);
    componente.enviar();
    expect(restaurante.crearPedido).not.toHaveBeenCalled();
    expect(componente.error).toContain('estadía en curso');
  });

  it('si falla un platillo conserva el pedido y reintenta sobre él', () => {
    crear();
    componente.elegirCliente(cliente);
    componente.agregar(componente.platillos[0]);
    componente.agregar(componente.platillos[1]);
    restaurante.agregarPlatillo.and.returnValues(of(true), throwError(() => new HttpErrorResponse({
      status: 400, error: { error: 'La operación no cumple las reglas del restaurante.' }
    })));
    componente.enviar();
    expect(componente.enviado).toBeFalse();
    expect(componente.carrito.map(l => l.platillo.id)).toEqual([2]);
    expect(componente.error).toContain('ya no está disponible');

    restaurante.agregarPlatillo.and.returnValue(of(true));
    componente.enviar();
    expect(restaurante.crearPedido).toHaveBeenCalledTimes(1);
    expect(componente.enviado).toBeTrue();
  });

  it('si solo falla la recarga final, reintentar vuelve a cargar el pedido sin repetir platillos', () => {
    crear();
    componente.elegirCliente(cliente);
    componente.agregar(componente.platillos[0]);
    restaurante.listarDetalles.and.returnValues(throwError(() => new HttpErrorResponse({ status: 403 })), of([]));
    componente.enviar();
    expect(componente.enviado).toBeFalse();
    expect(componente.carrito.length).toBe(0);

    componente.enviar();
    expect(restaurante.crearPedido).toHaveBeenCalledTimes(1);
    expect(restaurante.agregarPlatillo).toHaveBeenCalledTimes(1);
    expect(componente.enviado).toBeTrue();
  });

  it('cobra el pedido con tarjeta pidiendo la referencia', () => {
    crear();
    componente.elegirCliente(cliente);
    componente.agregar(componente.platillos[0]);
    componente.enviar();
    componente.formularioPago.controls.metodoPagoId.setValue(2);
    componente.cobrar();
    expect(restaurante.pagarPedido).not.toHaveBeenCalled();
    expect(componente.referenciaInvalida).toBeTrue();
    componente.formularioPago.patchValue({ referencia: ' AUT-9 ', ultimosDigitos: '4242' });
    componente.cobrar();
    expect(restaurante.pagarPedido).toHaveBeenCalledWith({ pedidoId: 40, metodoPagoId: 2, referencia: 'AUT-9', ultimosDigitos: '4242' });
    expect(componente.factura?.numeroFactura).toBe('FAC-1');
  });

  it('explica el 403 del catálogo de platillos', () => {
    crear();
    restaurante.listarPlatillos.and.returnValue(throwError(() => new HttpErrorResponse({ status: 403 })));
    componente.cargarMenu();
    expect(componente.errorMenu).toContain('permiso para ver el menú');
  });
});
