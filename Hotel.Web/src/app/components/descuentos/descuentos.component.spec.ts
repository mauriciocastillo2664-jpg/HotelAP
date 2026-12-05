import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { IDescuento } from '../../modelo/administracion';
import { AdministracionService } from '../../services/administracion.service';
import { DescuentosComponent } from './descuentos.component';

describe('DescuentosComponent', () => {
  let componente: DescuentosComponent;
  let servicio: jasmine.SpyObj<AdministracionService>;

  const descuento = (id: number, nombre: string, extra: Partial<IDescuento> = {}): IDescuento => ({
    id, nombre, codigo: null, tipo: 'Porcentaje', valor: 10, aplicaA: 'Ambos', fechaInicio: null, fechaFin: null, activo: true, ...extra
  });

  beforeEach(() => {
    servicio = jasmine.createSpyObj<AdministracionService>('AdministracionService', [
      'listarDescuentos', 'crearDescuento', 'modificarDescuento', 'desactivarDescuento'
    ]);
    servicio.listarDescuentos.and.returnValue(of([
      descuento(1, 'Cliente frecuente'),
      descuento(2, 'Bienvenida', { codigo: 'BIENVENIDA', tipo: 'MontoFijo', valor: 20, fechaInicio: '2026-01-01', fechaFin: '2027-12-31' }),
      descuento(3, 'Navidad', { codigo: 'NAVIDAD', fechaInicio: '2026-12-15' }),
      descuento(4, 'Viejo', { codigo: 'VIEJO', activo: false })
    ]));
    servicio.crearDescuento.and.callFake(d => of({ ...d, id: 10 }));
    servicio.modificarDescuento.and.callFake(d => of(d));
    servicio.desactivarDescuento.and.returnValue(of(true));
    TestBed.configureTestingModule({ providers: [{ provide: AdministracionService, useValue: servicio }] });
    componente = TestBed.runInInjectionContext(() => new DescuentosComponent());
    componente.hoy = '2026-12-04';
    componente.ngOnInit();
  });

  it('cuenta y filtra por vigencia y forma de aplicarse', () => {
    expect(componente.contar('todos')).toBe(3);
    expect(componente.contar('vigentes')).toBe(2);
    expect(componente.contar('codigo')).toBe(2);
    expect(componente.contar('cliente')).toBe(1);
    expect(componente.contar('inactivos')).toBe(1);
    expect(componente.vigencia(componente.descuentos[2])).toBe('programado');
    componente.busqueda.setValue('bienv');
    expect(componente.filtrados.map(d => d.id)).toEqual([2]);
  });

  it('describe la vigencia', () => {
    expect(componente.textoVigencia(componente.descuentos[0])).toBe('Sin fecha límite');
    expect(componente.textoVigencia(componente.descuentos[1])).toBe('01/01/2026 – 31/12/2027');
    expect(componente.textoVigencia(componente.descuentos[2])).toBe('Desde el 15/12/2026');
  });

  it('crea un descuento con el código en mayúsculas y sin fechas vacías', () => {
    componente.nuevo();
    componente.formulario.patchValue({ nombre: ' Verano ', codigo: ' verano-10 ', valor: 15, aplicaA: 'Hospedaje' });
    componente.guardar();
    expect(servicio.crearDescuento).toHaveBeenCalledWith({
      id: 0, nombre: 'Verano', codigo: 'VERANO-10', tipo: 'Porcentaje', valor: 15, aplicaA: 'Hospedaje',
      fechaInicio: null, fechaFin: null, activo: true
    });
    expect(componente.mensaje).toContain('Verano');
  });

  it('sin código queda asignado al cliente', () => {
    componente.nuevo();
    componente.formulario.patchValue({ nombre: 'Convenio', codigo: '', valor: 5 });
    componente.guardar();
    expect(servicio.crearDescuento).toHaveBeenCalledWith(jasmine.objectContaining({ codigo: null }));
  });

  it('rechaza porcentajes mayores que 100 y fechas invertidas', () => {
    componente.nuevo();
    componente.formulario.patchValue({ nombre: 'Mal', valor: 150, fechaInicio: '2027-01-10', fechaFin: '2027-01-01' });
    componente.guardar();
    expect(servicio.crearDescuento).not.toHaveBeenCalled();
    expect(componente.errorValor).toBe('Un porcentaje no puede pasar de 100.');
    expect(componente.rangoInvalido).toBeTrue();

    componente.formulario.patchValue({ tipo: 'MontoFijo', fechaInicio: '' });
    expect(componente.errorValor).toBe('');
  });

  it('explica el código repetido', () => {
    servicio.modificarDescuento.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409 })));
    componente.editar(componente.descuentos[2]);
    componente.formulario.patchValue({ codigo: 'bienvenida' });
    componente.guardar();
    expect(componente.error).toBe('Ya existe un descuento con el código BIENVENIDA.');
  });

  it('desactiva y reactiva tras confirmar', () => {
    componente.prepararCambio(componente.descuentos[0]);
    componente.confirmarCambio();
    expect(servicio.desactivarDescuento).toHaveBeenCalledWith(1);
    expect(componente.descuentos[0].activo).toBeFalse();

    componente.prepararCambio(componente.descuentos[3]);
    componente.confirmarCambio();
    expect(servicio.modificarDescuento).toHaveBeenCalledWith(jasmine.objectContaining({ id: 4, activo: true }));
    expect(componente.cambio).toBeNull();
  });
});
