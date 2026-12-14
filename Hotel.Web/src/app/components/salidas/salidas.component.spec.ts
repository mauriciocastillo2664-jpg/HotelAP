import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { ICliente } from '../../modelo/cliente';
import { IPago } from '../../modelo/finanzas';
import { IReservacion } from '../../modelo/reservacion';
import { AutenticacionService } from '../../services/autenticacion.service';
import { ClienteService } from '../../services/cliente.service';
import { EstadiaService } from '../../services/estadia.service';
import { FinanzasService } from '../../services/finanzas.service';
import { HabitacionService } from '../../services/habitacion.service';
import { ReservacionService } from '../../services/reservacion.service';
import { TipoHabitacionService } from '../../services/tipo-habitacion.service';
import { SalidasComponent } from './salidas.component';

describe('SalidasComponent', () => {
  let componente: SalidasComponent;
  let reservaciones: jasmine.SpyObj<ReservacionService>;
  let estadias: jasmine.SpyObj<EstadiaService>;
  let finanzas: jasmine.SpyObj<FinanzasService>;

  const base: IReservacion = {
    id: 1, codigo: 'HOT-2026-12-00001', clienteId: 8, fechaInicio: '2026-12-08', fechaFin: '2026-12-10',
    cantidadAdultos: 2, cantidadNinos: 0, estadoReservacionId: 3, descuentoId: null, subtotal: 100000, descuento: 0,
    impuestos: 16000, total: 116000, anticipoRequerido: 34800, observaciones: null, motivoCancelacion: null,
    usuarioCreacionId: 1, fechaCreacion: '2026-12-01T10:00:00', rowVersion: 'AAAAAAAAB9E='
  };
  const saleHoy = base;
  const atrasada: IReservacion = { ...base, id: 2, codigo: 'HOT-2026-12-00002', fechaFin: '2026-12-09' };
  const despues: IReservacion = { ...base, id: 3, codigo: 'HOT-2026-12-00003', fechaFin: '2026-12-13' };
  const confirmada: IReservacion = { ...base, id: 4, codigo: 'HOT-2026-12-00004', estadoReservacionId: 2 };
  const pagado: IPago = {
    id: 5, clienteId: 8, reservacionId: 1, pedidoId: null, montoTotal: 116000, totalAbonado: 116000, saldo: 0,
    estadoPagoId: 3, facturaId: null, fechaCreacion: '2026-12-01T10:00:00', fechaActualizacion: null, rowVersion: 'x'
  };

  function crear(hora = '10:00', permisos = ['Estadias.CheckOut', 'Reservaciones.Leer', 'Clientes.Leer', 'Pagos.Leer', 'Facturas.Ver']): void {
    reservaciones = jasmine.createSpyObj<ReservacionService>('ReservacionService', ['listarTodas', 'obtener', 'listarHabitaciones']);
    estadias = jasmine.createSpyObj<EstadiaService>('EstadiaService', ['registrarSalida', 'listar']);
    finanzas = jasmine.createSpyObj<FinanzasService>('FinanzasService', ['listarCargos', 'obtenerPagoReservacion', 'obtenerFactura', 'obtenerDetalleCuenta']);
    finanzas.obtenerDetalleCuenta.and.returnValue(of({
      reservacionId: 1, codigo: 'HOT-2026-12-00001', total: 116000, pagado: 116000, saldo: 0, abonos: [],
      lineas: [
        { tipo: 'Hospedaje', descripcion: 'Hospedaje: 2 noches', detalle: null, fecha: null, monto: 100000 },
        { tipo: 'Impuesto', descripcion: 'IVA del hospedaje', detalle: null, fecha: null, monto: 16000 }
      ]
    }));
    const habitaciones = jasmine.createSpyObj<HabitacionService>('HabitacionService', ['obtener']);
    const clientes = jasmine.createSpyObj<ClienteService>('ClienteService', ['obtener']);
    const tipos = jasmine.createSpyObj<TipoHabitacionService>('TipoHabitacionService', ['listar']);
    reservaciones.listarTodas.and.returnValue(of([despues, saleHoy, atrasada, confirmada]));
    reservaciones.obtener.and.callFake(id => of([saleHoy, atrasada, despues, confirmada].find(r => r.id === id)!));
    reservaciones.listarHabitaciones.and.returnValue(of([]));
    estadias.listar.and.returnValue(of([{ id: 7, reservacionId: 1, checkInReal: '2026-12-08T15:10:00', checkOutReal: null,
      usuarioCheckInId: 1, usuarioCheckOutId: null, codigoAcceso: '482913' }]));
    finanzas.listarCargos.and.returnValue(of([]));
    finanzas.obtenerPagoReservacion.and.returnValue(of(pagado));
    tipos.listar.and.returnValue(of([]));
    clientes.obtener.and.callFake(id => of({ id, nombres: 'Ana', apellidos: `Cliente ${id}`, email: 'ana@correo.com' } as ICliente));
    const autenticacion = { tienePermiso: (permiso: string) => permisos.includes(permiso) };
    TestBed.configureTestingModule({
      providers: [
        { provide: ReservacionService, useValue: reservaciones },
        { provide: EstadiaService, useValue: estadias },
        { provide: FinanzasService, useValue: finanzas },
        { provide: HabitacionService, useValue: habitaciones },
        { provide: ClienteService, useValue: clientes },
        { provide: TipoHabitacionService, useValue: tipos },
        { provide: AutenticacionService, useValue: autenticacion }
      ]
    });
    componente = TestBed.runInInjectionContext(() => new SalidasComponent());
    componente.reloj = () => new Date(`2026-12-10T${hora}:00`);
    componente.ngOnInit();
  }

  it('lista solo estadías en curso, primero las atrasadas', () => {
    crear();
    expect(componente.enCurso.map(r => r.id)).toEqual([2, 1, 3]);
    expect(componente.salenHoy).toBe(2);
    expect(componente.textoSalida(atrasada)).toBe('Atrasada 1 día');
    expect(componente.textoSalida(saleHoy)).toBe('Sale hoy');
    expect(componente.textoSalida(despues)).toBe('Sale en 3 días');
  });

  it('con saldo en cero registra la salida y muestra la factura', () => {
    crear();
    componente.seleccionar(saleHoy);
    expect(componente.saldo).toBe(0);
    expect(componente.salidaTardia).toBeFalse();
    expect(componente.puedeRegistrar).toBeTrue();
    estadias.registrarSalida.and.returnValue(of(true));
    finanzas.obtenerPagoReservacion.and.returnValue(of({ ...pagado, facturaId: 9 }));
    finanzas.obtenerFactura.and.returnValue(of({
      id: 9, numeroFactura: 'FAC-2026-000009', clienteId: 8, reservacionId: 1, pedidoId: null, subtotal: 100000,
      descuento: 0, impuestos: 16000, total: 116000, totalPagado: 116000, fechaEmision: '2026-12-10T10:00:00', usuarioId: 1
    }));
    reservaciones.obtener.and.returnValue(of({ ...saleHoy, estadoReservacionId: 4 }));
    componente.registrarSalida();
    expect(estadias.registrarSalida).toHaveBeenCalledWith(1);
    expect(componente.finalizada?.factura?.numeroFactura).toBe('FAC-2026-000009');
    expect(componente.enCurso.map(r => r.id)).toEqual([2, 3]);
  });

  it('si sale antes de la fecha prevista pide confirmarlo antes de registrar', () => {
    crear();
    componente.seleccionar(despues);
    expect(componente.salidaAnticipada).toBeTrue();
    expect(componente.nochesSinUsar).toBe(3);
    expect(componente.puedeRegistrar).toBeFalse();
    componente.registrarSalida();
    expect(estadias.registrarSalida).not.toHaveBeenCalled();
    componente.confirmaAnticipada = true;
    expect(componente.puedeRegistrar).toBeTrue();
    componente.seleccionar(saleHoy);
    expect(componente.confirmaAnticipada).toBeFalse();
    expect(componente.puedeRegistrar).toBeTrue();
  });

  it('muestra cada concepto de la cuenta antes de la salida', () => {
    crear();
    componente.seleccionar(saleHoy);
    expect(finanzas.obtenerDetalleCuenta).toHaveBeenCalledWith(1);
    expect(componente.cuenta?.detalle?.lineas.length).toBe(2);
  });

  it('muestra todas las habitaciones de la reservación', () => {
    crear();
    reservaciones.listarHabitaciones.and.returnValue(of([
      { id: 1, reservacionId: 1, habitacionId: 4, fechaInicio: base.fechaInicio, fechaFin: base.fechaFin, subtotal: 50000 },
      { id: 2, reservacionId: 1, habitacionId: 5, fechaInicio: base.fechaInicio, fechaFin: base.fechaFin, subtotal: 50000 }
    ]));
    const habitaciones = TestBed.inject(HabitacionService) as jasmine.SpyObj<HabitacionService>;
    habitaciones.obtener.and.callFake(id => of({ id, numero: id === 4 ? '201' : '202', piso: 2, tipoHabitacionId: 2,
      estadoHabitacionId: 3, activo: true, rowVersion: 'x' }));
    componente.seleccionar(saleHoy);
    expect(componente.cuenta?.habitaciones.map(info => info.habitacion.numero)).toEqual(['201', '202']);
  });

  it('con saldo pendiente no permite registrar la salida', () => {
    crear();
    finanzas.obtenerPagoReservacion.and.returnValue(of({ ...pagado, totalAbonado: 34800, saldo: 81200 }));
    componente.seleccionar(saleHoy);
    expect(componente.saldo).toBe(81200);
    expect(componente.puedeRegistrar).toBeFalse();
    componente.registrarSalida();
    expect(estadias.registrarSalida).not.toHaveBeenCalled();
  });

  it('avisa la salida tardía con el cargo estimado y la permite para que el sistema lo agregue', () => {
    crear('13:30');
    componente.seleccionar(saleHoy);
    expect(componente.salidaTardia).toBeTrue();
    // 100 000 / 2 noches × 50 % = 25 000, más 16 % de iva
    expect(componente.cargoTardioEstimado).toBe(29000);
    expect(componente.puedeRegistrar).toBeTrue();
  });

  it('si ya se cobró la salida tardía no la vuelve a avisar', () => {
    crear('13:30');
    finanzas.listarCargos.and.returnValue(of([{ id: 1, reservacionId: 1, concepto: 'Salida tardía (late check-out)',
      monto: 25000, impuesto: 4000, esLateCheckout: true, usuarioId: 1, fecha: '2026-12-10T13:00:00' }]));
    componente.seleccionar(saleHoy);
    expect(componente.salidaTardia).toBeFalse();
    expect(componente.totalCargos).toBe(29000);
  });

  it('si la API falla vuelve a consultar la cuenta para mostrar el saldo real', () => {
    crear('13:30');
    componente.seleccionar(saleHoy);
    estadias.registrarSalida.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
    finanzas.obtenerPagoReservacion.and.returnValue(of({ ...pagado, montoTotal: 145000, saldo: 29000 }));
    componente.registrarSalida();
    expect(componente.error).toContain('saldo pendiente');
    expect(componente.saldo).toBe(29000);
    expect(componente.puedeRegistrar).toBeFalse();
  });

  it('sin permiso de pagos no consulta el pago y deja que el sistema valide', () => {
    crear('10:00', ['Estadias.CheckOut', 'Reservaciones.Leer']);
    componente.seleccionar(saleHoy);
    expect(finanzas.obtenerPagoReservacion).not.toHaveBeenCalled();
    expect(componente.saldo).toBeNull();
    expect(componente.puedeRegistrar).toBeTrue();
  });
});
