import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { of, throwError } from 'rxjs';
import { IPago } from '../../modelo/finanzas';
import { IHabitacionDisponible, IReservacion, fechaIso, sumarDias } from '../../modelo/reservacion';
import { AutenticacionService } from '../../services/autenticacion.service';
import { FinanzasService } from '../../services/finanzas.service';
import { HabitacionService } from '../../services/habitacion.service';
import { ReservacionService } from '../../services/reservacion.service';
import { MisReservacionesComponent } from './mis-reservaciones.component';

describe('MisReservacionesComponent', () => {
  const hoy = fechaIso(new Date());
  const dia = (dias: number) => sumarDias(hoy, dias);
  let componente: MisReservacionesComponent;
  let reservaciones: jasmine.SpyObj<ReservacionService>;
  let finanzas: jasmine.SpyObj<FinanzasService>;

  const reservacion = (id: number, estado: number, inicio: number, fin: number, extra: Partial<IReservacion> = {}): IReservacion => ({
    id, codigo: `HOT-${id}`, clienteId: 1, fechaInicio: dia(inicio), fechaFin: dia(fin), cantidadAdultos: 2, cantidadNinos: 0,
    estadoReservacionId: estado, descuentoId: null, subtotal: 100000, descuento: 0, impuestos: 16000, total: 116000,
    anticipoRequerido: 34800, observaciones: null, motivoCancelacion: null, usuarioCreacionId: null, fechaCreacion: hoy,
    rowVersion: 'AA==', ...extra
  });

  const pago: IPago = {
    id: 7, clienteId: 1, reservacionId: 1, pedidoId: null, montoTotal: 116000, totalAbonado: 20000, saldo: 96000,
    estadoPagoId: 2, facturaId: null, fechaCreacion: hoy, fechaActualizacion: null, rowVersion: 'AA=='
  };

  const lista = [
    reservacion(1, 1, 5, 7),
    reservacion(2, 2, 20, 22),
    reservacion(3, 3, -1, 2),
    reservacion(4, 4, -30, -28),
    reservacion(5, 5, 10, 12),
    reservacion(6, 2, -10, -8)
  ];

  function crear(clienteId: number | null = 1, consulta: Record<string, string> = {}): void {
    reservaciones = jasmine.createSpyObj<ReservacionService>('ReservacionService',
      ['listarTodas', 'obtener', 'listarHabitaciones', 'listarHistorial', 'modificar', 'cancelar', 'buscarDisponibilidad', 'crear']);
    finanzas = jasmine.createSpyObj<FinanzasService>('FinanzasService',
      ['listarPagosCliente', 'obtenerPagoReservacion', 'listarAbonos', 'obtenerFactura', 'listarDetallesFactura']);
    reservaciones.listarTodas.and.returnValue(of(lista));
    reservaciones.obtener.and.callFake(id => of(lista.find(r => r.id === id)!));
    reservaciones.listarHabitaciones.and.returnValue(of([{ id: 1, reservacionId: 1, habitacionId: 3, fechaInicio: dia(5), fechaFin: dia(7), subtotal: 100000 }]));
    reservaciones.listarHistorial.and.returnValue(of([
      { id: 1, reservacionId: 1, estadoAnteriorId: null, estadoNuevoId: 1, usuarioId: 1, motivo: null, fecha: hoy },
      { id: 2, reservacionId: 1, estadoAnteriorId: 1, estadoNuevoId: 2, usuarioId: 1, motivo: null, fecha: hoy }
    ]));
    finanzas.listarPagosCliente.and.returnValue(of([pago]));
    finanzas.obtenerPagoReservacion.and.callFake((_, id) => of(id === 1 ? pago : null));
    finanzas.listarAbonos.and.returnValue(of([]));
    const habitaciones = jasmine.createSpyObj<HabitacionService>('HabitacionService', ['obtener']);
    habitaciones.obtener.and.returnValue(of({ id: 3, numero: '203', piso: 2, tipoHabitacionId: 1, estadoHabitacionId: 2, activo: true, rowVersion: '' }));

    TestBed.configureTestingModule({
      providers: [
        { provide: ReservacionService, useValue: reservaciones },
        { provide: FinanzasService, useValue: finanzas },
        { provide: HabitacionService, useValue: habitaciones },
        { provide: AutenticacionService, useValue: { usuario: () => ({ clienteId }) } },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(consulta) } } }
      ]
    });
    componente = TestBed.runInInjectionContext(() => new MisReservacionesComponent());
    componente.ngOnInit();
  }

  it('sin cliente vinculado no consulta nada', () => {
    crear(null);
    expect(reservaciones.listarTodas).not.toHaveBeenCalled();
  });

  it('agrupa las reservaciones y muestra el saldo de cada una', () => {
    crear();
    expect(componente.visibles.map(r => r.id)).toEqual([1, 2]);
    expect(componente.contarGrupo('curso')).toBe(1);
    expect(componente.contarGrupo('anteriores')).toBe(2);
    expect(componente.contarGrupo('canceladas')).toBe(1);
    expect(componente.saldo(lista[0])).toBe(96000);
    expect(componente.saldo(lista[1])).toBeNull();
  });

  it('abre la reservación pedida en la dirección con su habitación, cuenta e historial', () => {
    crear(1, { reservacion: '1' });
    expect(componente.seleccionada?.codigo).toBe('HOT-1');
    expect(componente.detalle?.habitacion?.numero).toBe('203');
    expect(componente.anticipoPendiente).toBe(14800);
    expect(componente.detalle?.historial.map(r => componente.nombreHistorial(r))).toEqual(['Confirmada', 'Reservación creada']);
    expect(componente.editable).toBeTrue();
  });

  it('no deja editar una estadía en curso', () => {
    crear(1, { reservacion: '3' });
    expect(componente.grupo).toBe('curso');
    expect(componente.editable).toBeFalse();
  });

  it('exige un motivo y cancela', () => {
    crear(1, { reservacion: '1' });
    reservaciones.cancelar.and.returnValue(of(true));
    componente.abrirCancelar();
    componente.confirmarCancelacion();
    expect(reservaciones.cancelar).not.toHaveBeenCalled();
    expect(componente.error).toContain('motivo');

    componente.formularioCancelar.setValue({ motivo: '  Cambio de planes ' });
    componente.confirmarCancelacion();
    expect(reservaciones.cancelar).toHaveBeenCalledWith(1, 'Cambio de planes');
    expect(componente.grupo).toBe('canceladas');
    expect(componente.mensaje).toContain('cancelada');
  });

  it('no envía una modificación sin cambios y explica el rechazo de la API', () => {
    crear(1, { reservacion: '1' });
    componente.abrirModificar();
    componente.guardarModificacion();
    expect(reservaciones.modificar).not.toHaveBeenCalled();
    expect(componente.error).toBe('No cambiaste ningún dato.');

    reservaciones.modificar.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 400, error: { success: false, error: 'La operación no cumple las reglas del hospedaje.' }
    })));
    componente.formularioModificar.controls.cantidadAdultos.setValue(4);
    componente.guardarModificacion();
    expect(reservaciones.modificar).toHaveBeenCalledWith(jasmine.objectContaining({ reservacionId: 1, cantidadAdultos: 4 }));
    expect(componente.error).toContain('capacidad');
  });

  it('busca disponibilidad y reserva a nombre del huésped', () => {
    crear();
    const disponible: IHabitacionDisponible = {
      id: 3, numero: '203', piso: 2, tipo: 'Doble', precioBasePorNoche: 50000, noches: 1, costoSinImpuestos: 50000,
      amenidades: 'Wifi, Aire acondicionado', fotoPrincipal: null
    };
    reservaciones.buscarDisponibilidad.and.returnValue(of([disponible]));
    reservaciones.crear.and.returnValue(of(lista[0]));

    componente.abrirReserva();
    componente.formularioBusqueda.controls.fechaFin.setValue(dia(60));
    componente.buscarDisponibilidad();
    expect(reservaciones.buscarDisponibilidad).not.toHaveBeenCalled();

    componente.formularioBusqueda.controls.fechaFin.setValue(dia(3));
    componente.buscarDisponibilidad();
    componente.elegirHabitacion(disponible);
    expect(componente.amenidades(disponible)).toEqual(['Wifi', 'Aire acondicionado']);
    expect(componente.impuestoEstimado).toBe(8000);

    componente.formularioDatos.setValue({ codigoDescuento: 'bienvenida', observaciones: ' Llegamos tarde ' });
    componente.confirmarReserva();
    expect(reservaciones.crear).toHaveBeenCalledWith(jasmine.objectContaining({
      clienteId: 1, habitacionId: 3, codigoDescuento: 'BIENVENIDA', observaciones: 'Llegamos tarde'
    }));
    expect(componente.reservando).toBeFalse();
    expect(componente.seleccionada?.id).toBe(1);
    expect(componente.mensaje).toContain('HOT-1');
  });

  it('avisa si otra persona tomó la habitación', () => {
    crear();
    const disponible = { id: 3, numero: '203', piso: 2, tipo: 'Doble', precioBasePorNoche: 1, noches: 1, costoSinImpuestos: 1, amenidades: null, fotoPrincipal: null };
    reservaciones.buscarDisponibilidad.and.returnValue(of([disponible]));
    reservaciones.crear.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409 })));
    componente.abrirReserva();
    componente.buscarDisponibilidad();
    componente.elegirHabitacion(disponible);
    componente.confirmarReserva();
    expect(componente.errorReserva).toContain('Buscá la disponibilidad de nuevo');
    expect(componente.habitacion).toBeNull();
  });
});
