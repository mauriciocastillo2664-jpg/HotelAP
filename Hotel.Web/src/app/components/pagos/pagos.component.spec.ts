import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { of, throwError } from 'rxjs';
import { IAbono, IPago } from '../../modelo/finanzas';
import { IReservacion } from '../../modelo/reservacion';
import { AutenticacionService } from '../../services/autenticacion.service';
import { FinanzasService } from '../../services/finanzas.service';
import { ReservacionService } from '../../services/reservacion.service';
import { PagosComponent } from './pagos.component';

describe('PagosComponent', () => {
  let componente: PagosComponent;
  let finanzas: jasmine.SpyObj<FinanzasService>;

  const reservacion = {
    id: 1, codigo: 'HOT-2026-12-00001', clienteId: 8, estadoReservacionId: 1, total: 116000, anticipoRequerido: 34800
  } as IReservacion;
  const pago: IPago = {
    id: 5, clienteId: 8, reservacionId: 1, pedidoId: null, montoTotal: 116000, totalAbonado: 20000, saldo: 96000,
    estadoPagoId: 2, facturaId: null, fechaCreacion: '2026-12-01T10:00:00', fechaActualizacion: null, rowVersion: 'x'
  };
  const abono = (id: number, fecha: string, estado = 'Confirmado'): IAbono => ({
    id, pagoId: 5, metodoPagoId: 1, monto: 10000, referencia: null, ultimosDigitosTarjeta: null, estado,
    motivoReverso: null, fechaAbono: fecha, usuarioId: 1
  });

  function crear(permisos = ['Pagos.Leer', 'Pagos.Registrar', 'Pagos.Reversar'], cuenta: IPago | null = pago): void {
    finanzas = jasmine.createSpyObj<FinanzasService>('FinanzasService', ['obtenerPagoReservacion', 'listarAbonos', 'reversarAbono']);
    const reservaciones = jasmine.createSpyObj<ReservacionService>('ReservacionService', ['obtener']);
    finanzas.obtenerPagoReservacion.and.returnValue(of(cuenta));
    finanzas.listarAbonos.and.returnValue(of([abono(1, '2026-12-01T10:00:00'), abono(2, '2026-12-02T10:00:00', 'Reversado')]));
    reservaciones.obtener.and.returnValue(of(reservacion));
    TestBed.configureTestingModule({
      providers: [
        { provide: FinanzasService, useValue: finanzas },
        { provide: ReservacionService, useValue: reservaciones },
        { provide: AutenticacionService, useValue: { tienePermiso: (permiso: string) => permisos.includes(permiso) } },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({ reservacion: '1' }) } } }
      ]
    });
    componente = TestBed.runInInjectionContext(() => new PagosComponent());
  }

  it('lee la reservación del enlace y muestra la cuenta con los abonos más recientes primero', () => {
    crear();
    expect(componente.inicialId).toBe(1);
    componente.seleccionar(reservacion);
    expect(componente.saldo).toBe(96000);
    expect(componente.anticipoPendiente).toBe(14800);
    expect(componente.abonos.map(a => a.id)).toEqual([2, 1]);
    expect(componente.puedeCobrar).toBeTrue();
  });

  it('solo permite reversar abonos confirmados sin factura y con permiso', () => {
    crear();
    componente.seleccionar(reservacion);
    expect(componente.reversable(componente.abonos[1])).toBeTrue();
    expect(componente.reversable(componente.abonos[0])).toBeFalse();
    componente.pago = { ...pago, facturaId: 3 };
    expect(componente.reversable(componente.abonos[1])).toBeFalse();
  });

  it('sin permiso de reverso no ofrece reversar', () => {
    crear(['Pagos.Leer']);
    componente.seleccionar(reservacion);
    expect(componente.reversable(componente.abonos[1])).toBeFalse();
    expect(componente.puedeCobrar).toBeFalse();
  });

  it('exige el motivo y reversa el abono', () => {
    crear();
    componente.seleccionar(reservacion);
    finanzas.reversarAbono.and.returnValue(of(true));
    componente.prepararReverso(componente.abonos[1]);
    componente.confirmarReverso();
    expect(finanzas.reversarAbono).not.toHaveBeenCalled();
    componente.formularioReverso.controls.motivo.setValue('  Cobro duplicado ');
    componente.confirmarReverso();
    expect(finanzas.reversarAbono).toHaveBeenCalledWith(1, 'Cobro duplicado');
    expect(componente.abonoAReversar).toBeNull();
    expect(componente.mensaje).toContain('Se reversó');
  });

  it('explica el error genérico del reverso', () => {
    crear();
    componente.seleccionar(reservacion);
    finanzas.reversarAbono.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 400, error: { error: 'La operación no cumple las reglas del estado actual.' }
    })));
    componente.prepararReverso(componente.abonos[1]);
    componente.formularioReverso.controls.motivo.setValue('Error');
    componente.confirmarReverso();
    expect(componente.error).toContain('ya fue reversado o pertenece a una factura');
  });

  it('una reservación sin cuenta no lista abonos', () => {
    crear(undefined, null);
    componente.seleccionar(reservacion);
    expect(componente.pago).toBeNull();
    expect(finanzas.listarAbonos).not.toHaveBeenCalled();
  });
});
