import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { ICliente } from '../../modelo/cliente';
import { IHabitacion } from '../../modelo/habitacion';
import { IReservacion } from '../../modelo/reservacion';
import { AutenticacionService } from '../../services/autenticacion.service';
import { ClienteService } from '../../services/cliente.service';
import { EstadiaService } from '../../services/estadia.service';
import { HabitacionService } from '../../services/habitacion.service';
import { ReservacionService } from '../../services/reservacion.service';
import { TipoHabitacionService } from '../../services/tipo-habitacion.service';
import { EntradasComponent } from './entradas.component';

describe('EntradasComponent', () => {
  let componente: EntradasComponent;
  let reservaciones: jasmine.SpyObj<ReservacionService>;
  let estadias: jasmine.SpyObj<EstadiaService>;
  let habitaciones: jasmine.SpyObj<HabitacionService>;

  const base: IReservacion = {
    id: 1, codigo: 'HOT-2026-12-00001', clienteId: 8, fechaInicio: '2026-12-10', fechaFin: '2026-12-12',
    cantidadAdultos: 2, cantidadNinos: 0, estadoReservacionId: 2, descuentoId: null, subtotal: 100000, descuento: 0,
    impuestos: 16000, total: 116000, anticipoRequerido: 34800, observaciones: null, motivoCancelacion: null,
    usuarioCreacionId: 1, fechaCreacion: '2026-12-01T10:00:00', rowVersion: 'AAAAAAAAB9E='
  };
  const hoy = base;
  const atrasada: IReservacion = { ...base, id: 2, codigo: 'HOT-2026-12-00002', fechaInicio: '2026-12-09', clienteId: 9 };
  const sinAnticipo: IReservacion = { ...base, id: 3, codigo: 'HOT-2026-12-00003', estadoReservacionId: 1 };
  const futura: IReservacion = { ...base, id: 4, codigo: 'HOT-2026-12-00004', fechaInicio: '2026-12-14', fechaFin: '2026-12-15' };
  const lejana: IReservacion = { ...base, id: 5, codigo: 'HOT-2026-12-00005', fechaInicio: '2026-12-30', fechaFin: '2026-12-31' };
  const enCurso: IReservacion = { ...base, id: 6, codigo: 'HOT-2026-12-00006', estadoReservacionId: 3 };
  const habitacion: IHabitacion = { id: 4, numero: '201', piso: 2, tipoHabitacionId: 2, estadoHabitacionId: 2, activo: true, rowVersion: 'x' };

  function crear(hora = '16:00', permisos = ['Estadias.CheckIn', 'Reservaciones.Leer', 'Clientes.Leer']): void {
    reservaciones = jasmine.createSpyObj<ReservacionService>('ReservacionService', ['listarTodas', 'obtener', 'listarHabitaciones']);
    estadias = jasmine.createSpyObj<EstadiaService>('EstadiaService', ['registrarEntrada', 'listar']);
    habitaciones = jasmine.createSpyObj<HabitacionService>('HabitacionService', ['obtener']);
    const clientes = jasmine.createSpyObj<ClienteService>('ClienteService', ['obtener']);
    const tipos = jasmine.createSpyObj<TipoHabitacionService>('TipoHabitacionService', ['listar']);
    reservaciones.listarTodas.and.returnValue(of([hoy, atrasada, sinAnticipo, futura, lejana, enCurso]));
    reservaciones.obtener.and.callFake(id => of([hoy, atrasada, sinAnticipo, futura, lejana, enCurso].find(r => r.id === id)!));
    reservaciones.listarHabitaciones.and.returnValue(of([
      { id: 1, reservacionId: 1, habitacionId: 4, fechaInicio: base.fechaInicio, fechaFin: base.fechaFin, subtotal: 100000 }
    ]));
    habitaciones.obtener.and.returnValue(of(habitacion));
    tipos.listar.and.returnValue(of([{ id: 2, nombre: 'Doble', descripcion: null, capacidadAdultos: 2, capacidadNinos: 1,
      precioBasePorNoche: 50000, personasIncluidas: 2, cargoPersonaAdicional: 0, activo: true }]));
    clientes.obtener.and.callFake(id => of({ id, nombres: 'Ana', apellidos: `Cliente ${id}`, email: 'ana@correo.com' } as ICliente));
    const autenticacion = { tienePermiso: (permiso: string) => permisos.includes(permiso) };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ReservacionService, useValue: reservaciones },
        { provide: EstadiaService, useValue: estadias },
        { provide: HabitacionService, useValue: habitaciones },
        { provide: ClienteService, useValue: clientes },
        { provide: TipoHabitacionService, useValue: tipos },
        { provide: AutenticacionService, useValue: autenticacion }
      ]
    });
    componente = TestBed.runInInjectionContext(() => new EntradasComponent());
    componente.reloj = () => new Date(`2026-12-10T${hora}:00`);
    componente.ngOnInit();
  }

  it('separa llegadas, reservaciones sin anticipo y próximas llegadas', () => {
    crear();
    expect(componente.llegadas.map(r => r.id)).toEqual([2, 1]);
    expect(componente.sinAnticipo.map(r => r.id)).toEqual([3]);
    expect(componente.proximas.map(r => r.id)).toEqual([4]);
    expect(componente.textoLlegada(hoy)).toBe('Llega hoy');
    expect(componente.textoLlegada(atrasada)).toBe('Atrasada 1 día');
  });

  it('filtra por código o nombre del cliente', () => {
    crear();
    componente.filtro.setValue('cliente 9');
    expect(componente.llegadas.map(r => r.id)).toEqual([2]);
  });

  it('exige la lista completa y una nueva verificación cuando cambian los huéspedes', () => {
    crear();
    componente.seleccionar(hoy);
    expect(componente.puedeRegistrar).toBeFalse();
    componente.actualizarHuespedes(true);
    componente.versionHuespedes = 'AQIDBAUGBwg=';
    expect(componente.puedeRegistrar).toBeFalse();
    componente.identidadVerificada.setValue(true);
    expect(componente.puedeRegistrar).toBeTrue();
    componente.actualizarHuespedes(false);
    expect(componente.puedeRegistrar).toBeFalse();
    expect(componente.identidadVerificada.value).toBeFalse();
  });

  it('registra la entrada y muestra el código de acceso', () => {
    crear();
    componente.seleccionar(hoy);
    componente.actualizarHuespedes(true);
    componente.versionHuespedes = 'AQIDBAUGBwg=';
    componente.identidadVerificada.setValue(true);
    expect(componente.habitacionLista).toBeTrue();
    expect(componente.requiereAutorizacion).toBeFalse();
    estadias.registrarEntrada.and.returnValue(of(true));
    estadias.listar.and.returnValue(of([{ id: 7, reservacionId: 1, checkInReal: '2026-12-10T16:00:00', checkOutReal: null,
      usuarioCheckInId: 1, usuarioCheckOutId: null, codigoAcceso: '482913' }]));
    reservaciones.obtener.and.returnValue(of({ ...hoy, estadoReservacionId: 3 }));
    componente.registrarEntrada();
    expect(estadias.registrarEntrada).toHaveBeenCalledWith(1, false, true, 'AQIDBAUGBwg=');
    expect(componente.registrada?.estadia?.codigoAcceso).toBe('482913');
    expect(componente.seleccionada).toBeNull();
    expect(componente.llegadas.map(r => r.id)).toEqual([2]);
  });

  it('antes de la hora de entrada exige la autorización de un supervisor', () => {
    crear('10:30');
    componente.seleccionar(hoy);
    componente.actualizarHuespedes(true);
    componente.versionHuespedes = 'AQIDBAUGBwg=';
    componente.identidadVerificada.setValue(true);
    expect(componente.requiereAutorizacion).toBeTrue();
    expect(componente.puedeRegistrar).toBeFalse();
    componente.autorizacion.setValue(true);
    expect(componente.puedeRegistrar).toBeTrue();
    estadias.registrarEntrada.and.returnValue(of(true));
    estadias.listar.and.returnValue(of([]));
    componente.registrarEntrada();
    expect(estadias.registrarEntrada).toHaveBeenCalledWith(1, true, true, 'AQIDBAUGBwg=');
  });

  it('una llegada atrasada no necesita autorización aunque sea temprano', () => {
    crear('09:00');
    componente.seleccionar(atrasada);
    componente.actualizarHuespedes(true);
    componente.versionHuespedes = 'AQIDBAUGBwg=';
    componente.identidadVerificada.setValue(true);
    expect(componente.requiereAutorizacion).toBeFalse();
    expect(componente.puedeRegistrar).toBeTrue();
  });

  it('no permite registrar si la habitación no está lista', () => {
    crear();
    habitaciones.obtener.and.returnValue(of({ ...habitacion, estadoHabitacionId: 4 }));
    componente.seleccionar(hoy);
    componente.actualizarHuespedes(true);
    componente.versionHuespedes = 'AQIDBAUGBwg=';
    componente.identidadVerificada.setValue(true);
    expect(componente.habitacionLista).toBeFalse();
    expect(componente.puedeRegistrar).toBeFalse();
    componente.registrarEntrada();
    expect(estadias.registrarEntrada).not.toHaveBeenCalled();
    expect(componente.nombreEstadoHabitacion(4)).toBe('En limpieza');
  });

  it('muestra todas las habitaciones y exige que todas estén listas', () => {
    crear();
    reservaciones.listarHabitaciones.and.returnValue(of([
      { id: 1, reservacionId: 1, habitacionId: 4, fechaInicio: base.fechaInicio, fechaFin: base.fechaFin, subtotal: 50000 },
      { id: 2, reservacionId: 1, habitacionId: 5, fechaInicio: base.fechaInicio, fechaFin: base.fechaFin, subtotal: 50000 }
    ]));
    habitaciones.obtener.and.callFake(id => of(id === 5
      ? { ...habitacion, id: 5, numero: '202', estadoHabitacionId: 4 }
      : habitacion));
    componente.seleccionar(hoy);
    componente.actualizarHuespedes(true);
    componente.versionHuespedes = 'AQIDBAUGBwg=';
    componente.identidadVerificada.setValue(true);
    expect(componente.detalles.map(info => info.habitacion.numero)).toEqual(['201', '202']);
    expect(componente.noListas.map(info => info.habitacion.numero)).toEqual(['202']);
    expect(componente.puedeRegistrar).toBeFalse();
  });

  it('explica el conflicto cuando la API lo rechaza', () => {
    crear();
    componente.seleccionar(hoy);
    componente.actualizarHuespedes(true);
    componente.versionHuespedes = 'AQIDBAUGBwg=';
    componente.identidadVerificada.setValue(true);
    estadias.registrarEntrada.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409 })));
    componente.registrarEntrada();
    expect(componente.error).toContain('la habitación todavía no está lista');
    expect(componente.seleccionada).not.toBeNull();
  });

  it('muestra el error de la lista', () => {
    crear();
    reservaciones.listarTodas.and.returnValue(throwError(() => new HttpErrorResponse({ status: 403 })));
    componente.cargar();
    expect(componente.errorLista).toContain('permiso');
  });
});
