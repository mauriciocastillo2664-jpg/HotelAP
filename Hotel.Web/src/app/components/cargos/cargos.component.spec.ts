import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { of, throwError } from 'rxjs';
import { ICargoAdicional, IPago } from '../../modelo/finanzas';
import { IReservacion } from '../../modelo/reservacion';
import { AutenticacionService } from '../../services/autenticacion.service';
import { FinanzasService } from '../../services/finanzas.service';
import { CargosComponent } from './cargos.component';

describe('CargosComponent', () => {
  let componente: CargosComponent;
  let finanzas: jasmine.SpyObj<FinanzasService>;

  const reservacion = { id: 1, codigo: 'HOT-2026-12-00001', clienteId: 8, estadoReservacionId: 3 } as IReservacion;
  const cargo = (id: number, fecha: string): ICargoAdicional => ({
    id, reservacionId: 1, concepto: 'Minibar', monto: 10000, impuesto: 1600, esLateCheckout: false, usuarioId: 1, fecha
  });

  function crear(permisos = ['Cargos.Registrar', 'Pagos.Leer']): void {
    finanzas = jasmine.createSpyObj<FinanzasService>('FinanzasService', ['listarCargos', 'obtenerPagoReservacion', 'registrarCargo']);
    finanzas.listarCargos.and.returnValue(of([cargo(1, '2026-12-01T10:00:00'), cargo(2, '2026-12-02T10:00:00')]));
    finanzas.obtenerPagoReservacion.and.returnValue(of({ montoTotal: 139200, totalAbonado: 116000, saldo: 23200 } as IPago));
    finanzas.registrarCargo.and.returnValue(of(true));
    TestBed.configureTestingModule({
      providers: [
        { provide: FinanzasService, useValue: finanzas },
        { provide: AutenticacionService, useValue: { tienePermiso: (permiso: string) => permisos.includes(permiso) } },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({}) } } }
      ]
    });
    componente = TestBed.runInInjectionContext(() => new CargosComponent());
    componente.seleccionar(reservacion);
  }

  it('lista los cargos más recientes primero con el total con IVA', () => {
    crear();
    expect(componente.estadosConCargos).toEqual([3]);
    expect(componente.cargos.map(c => c.id)).toEqual([2, 1]);
    expect(componente.totalCargos).toBe(23200);
    expect(componente.saldo).toBe(23200);
  });

  it('sin permiso de pagos no consulta el saldo', () => {
    crear(['Cargos.Registrar']);
    expect(finanzas.obtenerPagoReservacion).not.toHaveBeenCalled();
    expect(componente.pago).toBeNull();
  });

  it('calcula el IVA y registra el cargo', () => {
    crear();
    componente.formulario.setValue({ concepto: '  Lavandería ', monto: 4500.5 });
    expect(componente.estimado).toEqual({ impuesto: 720.08, total: 5220.58 });
    componente.registrar();
    expect(finanzas.registrarCargo).toHaveBeenCalledWith(1, 'Lavandería', 4500.5);
    expect(componente.mensaje).toContain('Lavandería');
    expect(componente.formulario.controls.concepto.value).toBe('');
    expect(finanzas.listarCargos).toHaveBeenCalledTimes(2);
  });

  it('valida concepto y monto', () => {
    crear();
    componente.formulario.setValue({ concepto: '   ', monto: 0 });
    componente.registrar();
    expect(finanzas.registrarCargo).not.toHaveBeenCalled();
    expect(componente.conceptoInvalido).toBeTrue();
    expect(componente.montoInvalido).toBeTrue();
  });

  it('explica que solo las estadías en curso reciben cargos', () => {
    crear();
    finanzas.registrarCargo.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 400, error: { error: 'La operación no cumple las reglas del hospedaje.' }
    })));
    componente.formulario.setValue({ concepto: 'Minibar', monto: 1000 });
    componente.registrar();
    expect(componente.error).toContain('estadía en curso');
  });
});
