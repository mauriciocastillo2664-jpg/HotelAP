import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { of, throwError } from 'rxjs';
import { IPago } from '../../modelo/finanzas';
import { IReservacion } from '../../modelo/reservacion';
import { AutenticacionService } from '../../services/autenticacion.service';
import { FinanzasService } from '../../services/finanzas.service';
import { ReservacionService } from '../../services/reservacion.service';
import { RegistrarPagoComponent } from './registrar-pago.component';

describe('RegistrarPagoComponent', () => {
  let componente: RegistrarPagoComponent;
  let finanzas: jasmine.SpyObj<FinanzasService>;
  let reservaciones: jasmine.SpyObj<ReservacionService>;

  const reservacion = {
    id: 1, codigo: 'HOT-2026-12-00001', clienteId: 8, estadoReservacionId: 1, total: 116000, anticipoRequerido: 34800
  } as IReservacion;
  const pago: IPago = {
    id: 5, clienteId: 8, reservacionId: 1, pedidoId: null, montoTotal: 116000, totalAbonado: 0, saldo: 116000,
    estadoPagoId: 1, facturaId: null, fechaCreacion: '2026-12-01T10:00:00', fechaActualizacion: null, rowVersion: 'x'
  };

  function crear(permisos = ['Pagos.Leer', 'Pagos.Registrar']): void {
    finanzas = jasmine.createSpyObj<FinanzasService>('FinanzasService', ['obtenerPagoReservacion', 'registrarAbono']);
    reservaciones = jasmine.createSpyObj<ReservacionService>('ReservacionService', ['obtener']);
    finanzas.obtenerPagoReservacion.and.returnValue(of(pago));
    finanzas.registrarAbono.and.returnValue(of(true));
    reservaciones.obtener.and.returnValue(of(reservacion));
    TestBed.configureTestingModule({
      providers: [
        { provide: FinanzasService, useValue: finanzas },
        { provide: ReservacionService, useValue: reservaciones },
        { provide: AutenticacionService, useValue: { tienePermiso: (permiso: string) => permisos.includes(permiso) } },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({}) } } }
      ]
    });
    componente = TestBed.runInInjectionContext(() => new RegistrarPagoComponent());
    componente.ngOnInit();
    componente.seleccionar(reservacion);
  }

  it('muestra el saldo y lo que falta del anticipo', () => {
    crear();
    expect(componente.inicialId).toBeNull();
    expect(componente.saldo).toBe(116000);
    expect(componente.anticipoPendiente).toBe(34800);
  });

  it('no deja cobrar más que el saldo ni montos con tres decimales', () => {
    crear();
    componente.usarMonto(200000);
    expect(componente.superaSaldo).toBeTrue();
    componente.registrar();
    expect(finanzas.registrarAbono).not.toHaveBeenCalled();
    expect(componente.error).toContain('mayor que el saldo');
    componente.usarMonto(10.555);
    expect(componente.formulario.controls.monto.hasError('decimales')).toBeTrue();
  });

  it('la tarjeta exige la autorización y solo acepta cuatro dígitos', () => {
    crear();
    componente.formulario.controls.metodoPagoId.setValue(2);
    componente.usarMonto(34800);
    componente.formulario.controls.ultimosDigitos.setValue('4242424242');
    componente.registrar();
    expect(finanzas.registrarAbono).not.toHaveBeenCalled();
    expect(componente.referenciaInvalida).toBeTrue();
    expect(componente.digitosInvalidos).toBeTrue();
    componente.formulario.controls.referencia.setValue(' AUT-55 ');
    componente.formulario.controls.ultimosDigitos.setValue('4242');
    componente.registrar();
    expect(finanzas.registrarAbono).toHaveBeenCalledWith({
      reservacionId: 1, monto: 34800, metodoPagoId: 2, referencia: 'AUT-55', ultimosDigitos: '4242'
    });
  });

  it('al pasar a efectivo limpia la referencia y no la envía', () => {
    crear();
    componente.formulario.controls.metodoPagoId.setValue(3);
    componente.formulario.controls.referencia.setValue('TRF-1');
    componente.formulario.controls.metodoPagoId.setValue(1);
    expect(componente.formulario.controls.referencia.value).toBe('');
    componente.usarMonto(1000);
    componente.registrar();
    expect(finanzas.registrarAbono.calls.mostRecent().args[0].referencia).toBeNull();
  });

  it('avisa cuando el anticipo deja la reservación confirmada', () => {
    crear();
    reservaciones.obtener.and.returnValue(of({ ...reservacion, estadoReservacionId: 2 }));
    finanzas.obtenerPagoReservacion.and.returnValue(of({ ...pago, totalAbonado: 34800, saldo: 81200 }));
    componente.usarMonto(34800);
    componente.registrar();
    expect(componente.cobro).toEqual({ codigo: reservacion.codigo, monto: 34800, saldo: 81200, confirmada: true });
    expect(componente.seleccionada?.estadoReservacionId).toBe(2);
    expect(componente.formulario.controls.monto.value).toBeNull();
  });

  it('explica una referencia repetida', () => {
    crear();
    finanzas.registrarAbono.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409, error: { error: 'ya fue registrada' } })));
    componente.formulario.controls.metodoPagoId.setValue(3);
    componente.formulario.controls.referencia.setValue('TRF-1');
    componente.usarMonto(1000);
    componente.registrar();
    expect(componente.error).toContain('Ya existe un pago registrado con esa referencia');
    expect(finanzas.obtenerPagoReservacion).toHaveBeenCalledTimes(2);
  });
});
