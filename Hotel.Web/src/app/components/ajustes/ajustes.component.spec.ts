import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { of, throwError } from 'rxjs';
import { IAjusteCuenta, IPago } from '../../modelo/finanzas';
import { IReservacion } from '../../modelo/reservacion';
import { AutenticacionService } from '../../services/autenticacion.service';
import { FinanzasService } from '../../services/finanzas.service';
import { AjustesComponent } from './ajustes.component';

describe('AjustesComponent', () => {
  let componente: AjustesComponent;
  let finanzas: jasmine.SpyObj<FinanzasService>;

  const reservacion = { id: 1, codigo: 'HOT-2026-12-00001', clienteId: 8, estadoReservacionId: 2 } as IReservacion;
  const ajuste = (id: number, monto: number, fecha: string): IAjusteCuenta => ({
    id, reservacionId: 1, monto, motivo: 'Corrección', usuarioId: 1, autorizadoPorId: 1, fecha
  });

  function crear(permisos = ['Ajustes.Autorizar', 'Pagos.Leer']): void {
    finanzas = jasmine.createSpyObj<FinanzasService>('FinanzasService', ['listarAjustes', 'obtenerPagoReservacion', 'registrarAjuste']);
    finanzas.listarAjustes.and.returnValue(of([ajuste(1, 5000, '2026-12-01T10:00:00'), ajuste(2, -8000, '2026-12-02T10:00:00')]));
    finanzas.obtenerPagoReservacion.and.returnValue(of({ montoTotal: 116000, totalAbonado: 100000, saldo: 16000 } as IPago));
    finanzas.registrarAjuste.and.returnValue(of(true));
    TestBed.configureTestingModule({
      providers: [
        { provide: FinanzasService, useValue: finanzas },
        { provide: AutenticacionService, useValue: { tienePermiso: (permiso: string) => permisos.includes(permiso) } },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({ reservacion: '1' }) } } }
      ]
    });
    componente = TestBed.runInInjectionContext(() => new AjustesComponent());
    componente.seleccionar(reservacion);
  }

  it('lista los ajustes más recientes primero con su efecto neto', () => {
    crear();
    expect(componente.inicialId).toBe(1);
    expect(componente.ajustes.map(a => a.id)).toEqual([2, 1]);
    expect(componente.totalAjustes).toBe(-3000);
  });

  it('una rebaja se envía en negativo y no puede superar el saldo', () => {
    crear();
    componente.formulario.setValue({ tipo: 'rebaja', monto: 20000, motivo: 'Compensación' });
    expect(componente.superaSaldo).toBeTrue();
    componente.registrar();
    expect(finanzas.registrarAjuste).not.toHaveBeenCalled();
    expect(componente.error).toContain('mayor que el saldo');

    componente.formulario.setValue({ tipo: 'rebaja', monto: 6000, motivo: '  Compensación ' });
    expect(componente.saldoResultante).toBe(10000);
    componente.registrar();
    expect(finanzas.registrarAjuste).toHaveBeenCalledWith(1, -6000, 'Compensación');
    expect(componente.mensaje).toContain('rebaja');
    expect(componente.formulario.controls.tipo.value).toBe('rebaja');
  });

  it('un cargo se envía en positivo aunque supere el saldo', () => {
    crear();
    componente.formulario.setValue({ tipo: 'cargo', monto: 50000, motivo: 'Daño en la habitación' });
    expect(componente.superaSaldo).toBeFalse();
    expect(componente.saldoResultante).toBe(66000);
    componente.registrar();
    expect(finanzas.registrarAjuste).toHaveBeenCalledWith(1, 50000, 'Daño en la habitación');
  });

  it('exige un motivo', () => {
    crear();
    componente.formulario.setValue({ tipo: 'cargo', monto: 100, motivo: '   ' });
    componente.registrar();
    expect(componente.motivoInvalido).toBeTrue();
    expect(finanzas.registrarAjuste).not.toHaveBeenCalled();
  });

  it('explica el error genérico y vuelve a consultar la cuenta', () => {
    crear();
    finanzas.registrarAjuste.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 400, error: { error: 'La operación no cumple las reglas del estado actual.' }
    })));
    componente.formulario.setValue({ tipo: 'cargo', monto: 100, motivo: 'Prueba' });
    componente.registrar();
    expect(componente.error).toContain('debe seguir activa');
    expect(finanzas.listarAjustes).toHaveBeenCalledTimes(2);
  });
});
