import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { of, throwError } from 'rxjs';
import { ICliente } from '../../modelo/cliente';
import { IHabitacion } from '../../modelo/habitacion';
import { IEstadoReservacion, IReservacion, fechaIso, sumarDias } from '../../modelo/reservacion';
import { ITipoHabitacion } from '../../modelo/tipo-habitacion';
import { AutenticacionService } from '../../services/autenticacion.service';
import { ClienteService } from '../../services/cliente.service';
import { HabitacionService } from '../../services/habitacion.service';
import { ReservacionService } from '../../services/reservacion.service';
import { TipoHabitacionService } from '../../services/tipo-habitacion.service';
import { ReservacionesComponent } from './reservaciones.component';

describe('ReservacionesComponent', () => {
  let componente: ReservacionesComponent;
  let servicio: jasmine.SpyObj<ReservacionService>;
  let clientes: jasmine.SpyObj<ClienteService>;

  const hoy = fechaIso(new Date());
  const reservacion: IReservacion = {
    id: 3, codigo: 'HOT-2026-12-00003', clienteId: 8, fechaInicio: sumarDias(hoy, 5), fechaFin: sumarDias(hoy, 7),
    cantidadAdultos: 2, cantidadNinos: 0, estadoReservacionId: 1, descuentoId: null, subtotal: 120000, descuento: 0,
    impuestos: 19200, total: 139200, anticipoRequerido: 41760, observaciones: null, motivoCancelacion: null,
    usuarioCreacionId: 1, fechaCreacion: '2026-12-01T10:00:00', rowVersion: 'AAAAAAAAB9E='
  };
  const cancelada: IReservacion = { ...reservacion, id: 4, codigo: 'HOT-2026-12-00004', clienteId: 9, estadoReservacionId: 5 };
  const estados: IEstadoReservacion[] = [
    { id: 1, nombre: 'PendientePago', ocupaHabitacion: true },
    { id: 2, nombre: 'Confirmada', ocupaHabitacion: true },
    { id: 3, nombre: 'EnCurso', ocupaHabitacion: true },
    { id: 4, nombre: 'Completada', ocupaHabitacion: false },
    { id: 5, nombre: 'Cancelada', ocupaHabitacion: false }
  ];
  const cliente = { id: 8, nombres: 'Ana', apellidos: 'Mora', email: 'ana@correo.com' } as ICliente;
  const habitacion: IHabitacion = {
    id: 4, numero: '201', piso: 2, tipoHabitacionId: 2, estadoHabitacionId: 2, activo: true, rowVersion: 'AAAAAAAAB9E='
  };
  const tipo: ITipoHabitacion = {
    id: 2, nombre: 'Doble', descripcion: null, capacidadAdultos: 2, capacidadNinos: 1,
    precioBasePorNoche: 60000, personasIncluidas: 2, cargoPersonaAdicional: 10000, activo: true
  };

  function crear(permisos: string[], consulta: Record<string, string> = {}): void {
    servicio = jasmine.createSpyObj<ReservacionService>('ReservacionService', [
      'listar', 'obtener', 'modificar', 'cancelar', 'listarHabitaciones', 'listarHuespedes', 'listarHistorial', 'listarEstados'
    ]);
    clientes = jasmine.createSpyObj<ClienteService>('ClienteService', ['obtener']);
    const habitaciones = jasmine.createSpyObj<HabitacionService>('HabitacionService', ['obtener']);
    const tipos = jasmine.createSpyObj<TipoHabitacionService>('TipoHabitacionService', ['listar']);
    servicio.listar.and.returnValue(of([reservacion, cancelada]));
    servicio.listarEstados.and.returnValue(of(estados));
    servicio.obtener.and.returnValue(of(reservacion));
    servicio.listarHabitaciones.and.returnValue(of([
      { id: 1, reservacionId: 3, habitacionId: 4, fechaInicio: reservacion.fechaInicio, fechaFin: reservacion.fechaFin, subtotal: 120000 }
    ]));
    servicio.listarHuespedes.and.returnValue(of([]));
    servicio.listarHistorial.and.returnValue(of([
      { id: 1, reservacionId: 3, estadoAnteriorId: null, estadoNuevoId: 1, usuarioId: 1, motivo: 'Creación', fecha: '2026-12-01T10:00:00' },
      { id: 2, reservacionId: 3, estadoAnteriorId: 1, estadoNuevoId: 1, usuarioId: 1, motivo: 'Modificación', fecha: '2026-12-02T10:00:00' }
    ]));
    clientes.obtener.and.callFake(id => id === 8 ? of(cliente) : throwError(() => new HttpErrorResponse({ status: 404 })));
    habitaciones.obtener.and.returnValue(of(habitacion));
    tipos.listar.and.returnValue(of([tipo]));
    const autenticacion = { tienePermiso: (permiso: string) => permisos.includes(permiso) };
    TestBed.configureTestingModule({
      providers: [
        { provide: ReservacionService, useValue: servicio },
        { provide: ClienteService, useValue: clientes },
        { provide: HabitacionService, useValue: habitaciones },
        { provide: TipoHabitacionService, useValue: tipos },
        { provide: AutenticacionService, useValue: autenticacion },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(consulta) } } }
      ]
    });
    componente = TestBed.runInInjectionContext(() => new ReservacionesComponent());
    componente.ngOnInit();
  }

  const todos = ['Reservaciones.Leer', 'Reservaciones.Modificar', 'Reservaciones.Cancelar', 'Clientes.Leer'];

  it('carga la lista con nombres de clientes y estados legibles', () => {
    crear(todos);
    expect(componente.reservaciones.length).toBe(2);
    expect(componente.nombreCliente(8)).toBe('Ana Mora');
    expect(componente.nombreCliente(9)).toBe('Cliente #9');
    expect(componente.nombreEstado(1)).toBe('Pendiente de pago');
    expect(componente.claseEstado(5)).toContain('estado-cancelada');
    expect(clientes.obtener).toHaveBeenCalledTimes(2);
  });

  it('sin permiso de clientes no los consulta', () => {
    crear(['Reservaciones.Leer']);
    expect(clientes.obtener).not.toHaveBeenCalled();
    expect(componente.nombreCliente(8)).toBe('Cliente #8');
  });

  it('filtra por estado y por código o nombre del cliente', () => {
    crear(todos);
    componente.filtroEstado = 5;
    expect(componente.reservacionesVisibles).toEqual([cancelada]);
    componente.filtroEstado = null;
    componente.filtro.setValue('ana');
    expect(componente.reservacionesVisibles).toEqual([reservacion]);
    componente.filtro.setValue('00004');
    expect(componente.reservacionesVisibles).toEqual([cancelada]);
    expect(componente.contarEstado(1)).toBe(1);
  });

  it('la nueva reservación se abre en ventana y al verla se cierra y muestra el detalle', () => {
    crear([...todos, 'Reservaciones.Crear']);
    componente.abrirNueva();
    expect(componente.creandoReservacion).toBeTrue();
    componente.verCreada(3);
    expect(componente.creandoReservacion).toBeFalse();
    expect(servicio.obtener).toHaveBeenCalledWith(3);
    expect(componente.seleccionada).toEqual(reservacion);
  });

  it('abre el detalle indicado en la dirección con habitación, tipo e historial reciente primero', () => {
    crear(todos, { reservacion: '3' });
    expect(servicio.obtener).toHaveBeenCalledWith(3);
    expect(componente.seleccionada).toEqual(reservacion);
    expect(componente.habitacionReservada?.habitacion.numero).toBe('201');
    expect(componente.habitacionReservada?.tipo?.nombre).toBe('Doble');
    expect(componente.historial[0].id).toBe(2);
  });

  it('muestra el día de la semana en español', () => {
    crear(todos);
    expect(componente.diaSemana('2026-12-14')).toBe('lun');
    expect(componente.diaSemana('2026-12-19')).toBe('sáb');
  });

  it('valida la capacidad del tipo antes de modificar', () => {
    crear(todos);
    componente.seleccionar(3);
    componente.abrirModificar();
    expect(componente.accion).toBe('modificar');
    componente.formularioModificar.controls.cantidadAdultos.setValue(3);
    expect(componente.errorCapacidad).toContain('hasta 2 adultos');
    componente.guardarModificacion();
    expect(servicio.modificar).not.toHaveBeenCalled();
    componente.formularioModificar.controls.cantidadAdultos.setValue(2);
    componente.formularioModificar.controls.cantidadNinos.setValue(2);
    expect(componente.errorCapacidad).toContain('3 personas');
  });

  it('no permite fechas invertidas ni pasadas al modificar', () => {
    crear(todos);
    componente.seleccionar(3);
    componente.abrirModificar();
    componente.formularioModificar.patchValue({ fechaInicio: sumarDias(hoy, 4), fechaFin: sumarDias(hoy, 2) });
    componente.guardarModificacion();
    expect(componente.fechaFinInvalida).toBeTrue();
    componente.formularioModificar.patchValue({ fechaInicio: sumarDias(hoy, -1), fechaFin: sumarDias(hoy, 2) });
    componente.guardarModificacion();
    expect(componente.fechaInicioInvalida).toBeTrue();
    expect(servicio.modificar).not.toHaveBeenCalled();
  });

  it('guarda la modificación y recarga la reservación', () => {
    crear(todos);
    componente.seleccionar(3);
    componente.abrirModificar();
    servicio.modificar.and.returnValue(of(true));
    const modificada = { ...reservacion, fechaFin: sumarDias(hoy, 8), total: 208800 };
    servicio.obtener.and.returnValue(of(modificada));
    componente.formularioModificar.controls.fechaFin.setValue(sumarDias(hoy, 8));
    expect(componente.nochesModificar).toBe(3);
    componente.guardarModificacion();
    expect(servicio.modificar).toHaveBeenCalledWith({
      reservacionId: 3, fechaInicio: reservacion.fechaInicio, fechaFin: sumarDias(hoy, 8), cantidadAdultos: 2, cantidadNinos: 0
    });
    expect(componente.accion).toBeNull();
    expect(componente.seleccionada?.total).toBe(208800);
    expect(componente.reservaciones[0].total).toBe(208800);
    expect(componente.mensaje).toContain('se modificó');
  });

  it('explica el error genérico de reglas de hospedaje al modificar', () => {
    crear(todos);
    componente.seleccionar(3);
    componente.abrirModificar();
    servicio.modificar.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 400, error: { success: false, error: 'La operación no cumple las reglas del hospedaje.' }
    })));
    componente.guardarModificacion();
    expect(componente.error).toContain('no está disponible en las nuevas fechas');
    expect(componente.accion).toBe('modificar');
  });

  it('exige un motivo para cancelar y luego cancela', () => {
    crear(todos);
    componente.seleccionar(3);
    componente.abrirCancelar();
    componente.confirmarCancelacion();
    expect(servicio.cancelar).not.toHaveBeenCalled();
    expect(componente.motivoInvalido).toBeTrue();
    servicio.cancelar.and.returnValue(of(true));
    servicio.obtener.and.returnValue(of({ ...reservacion, estadoReservacionId: 5, motivoCancelacion: 'Cambio de planes' }));
    componente.formularioCancelar.controls.motivo.setValue('  Cambio de planes ');
    componente.confirmarCancelacion();
    expect(servicio.cancelar).toHaveBeenCalledWith(3, 'Cambio de planes');
    expect(componente.seleccionada?.estadoReservacionId).toBe(5);
    expect(componente.editable).toBeFalse();
  });

  it('sin permisos de modificar o cancelar no abre las acciones', () => {
    crear(['Reservaciones.Leer']);
    componente.seleccionar(3);
    componente.abrirModificar();
    componente.abrirCancelar();
    expect(componente.accion).toBeNull();
  });

  it('no permite acciones sobre reservaciones canceladas', () => {
    crear(todos);
    servicio.obtener.and.returnValue(of(cancelada));
    componente.seleccionar(4);
    expect(componente.editable).toBeFalse();
    componente.abrirCancelar();
    expect(componente.accion).toBeNull();
  });
});
