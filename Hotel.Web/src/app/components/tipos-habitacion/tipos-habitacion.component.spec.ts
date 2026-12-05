import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { ITipoHabitacion } from '../../modelo/tipo-habitacion';
import { TipoHabitacionService } from '../../services/tipo-habitacion.service';
import { TiposHabitacionComponent } from './tipos-habitacion.component';

describe('TiposHabitacionComponent', () => {
  let componente: TiposHabitacionComponent;
  let servicio: jasmine.SpyObj<TipoHabitacionService>;
  const suite: ITipoHabitacion = {
    id: 3, nombre: 'Suite Ejecutiva', descripcion: 'Cama king', capacidadAdultos: 2, capacidadNinos: 1,
    precioBasePorNoche: 85000, personasIncluidas: 2, cargoPersonaAdicional: 15000, activo: true
  };

  beforeEach(() => {
    servicio = jasmine.createSpyObj<TipoHabitacionService>('TipoHabitacionService',
      ['listar', 'obtener', 'insertar', 'modificar', 'desactivar']);
    servicio.listar.and.returnValue(of([suite]));
    TestBed.configureTestingModule({ providers: [{ provide: TipoHabitacionService, useValue: servicio }] });
    componente = TestBed.runInInjectionContext(() => new TiposHabitacionComponent());
    componente.ngOnInit();
  });

  function llenarValido(): void {
    componente.formulario.patchValue({
      nombre: ' Suite Junior ', descripcion: '', capacidadAdultos: 2, capacidadNinos: 2,
      personasIncluidas: 2, precioBasePorNoche: 65000, cargoPersonaAdicional: 12000
    });
  }

  it('carga los tipos al iniciar', () => {
    expect(servicio.listar).toHaveBeenCalledTimes(1);
    expect(componente.tipos).toEqual([suite]);
  });

  it('describe la capacidad en singular y plural', () => {
    expect(componente.textoCapacidad(suite)).toBe('2 adultos · 1 niño');
  });

  it('no permite más personas incluidas que la capacidad total', () => {
    componente.nuevoTipo();
    llenarValido();
    componente.formulario.patchValue({ personasIncluidas: 5 });
    componente.guardar();
    expect(componente.formulario.hasError('excedeCapacidad')).toBeTrue();
    expect(servicio.insertar).not.toHaveBeenCalled();
  });

  it('rechaza precios en cero, con más de dos decimales o capacidades con decimales', () => {
    componente.nuevoTipo();
    llenarValido();
    componente.formulario.patchValue({ precioBasePorNoche: 0 });
    expect(componente.formulario.controls.precioBasePorNoche.invalid).toBeTrue();
    componente.formulario.patchValue({ precioBasePorNoche: 100.555 });
    expect(componente.formulario.controls.precioBasePorNoche.hasError('decimales')).toBeTrue();
    componente.formulario.patchValue({ capacidadAdultos: 1.5 });
    expect(componente.formulario.controls.capacidadAdultos.hasError('entero')).toBeTrue();
  });

  it('crea un tipo activo con el nombre recortado y la descripción vacía como null', () => {
    servicio.insertar.and.returnValue(of({ ...suite, id: 6, nombre: 'Suite Junior' }));
    componente.nuevoTipo();
    llenarValido();
    componente.guardar();
    expect(servicio.insertar).toHaveBeenCalledOnceWith({
      id: 0, nombre: 'Suite Junior', descripcion: null, capacidadAdultos: 2, capacidadNinos: 2,
      personasIncluidas: 2, precioBasePorNoche: 65000, cargoPersonaAdicional: 12000, activo: true
    });
    expect(componente.tipos.length).toBe(2);
    expect(componente.mensaje).toContain('creó');
  });

  it('al editar conserva el estado activo del tipo', () => {
    servicio.modificar.and.returnValue(of({ ...suite, precioBasePorNoche: 90000 }));
    componente.editar({ ...suite, activo: false });
    componente.formulario.patchValue({ precioBasePorNoche: 90000 });
    componente.guardar();
    expect(servicio.modificar).toHaveBeenCalledOnceWith(jasmine.objectContaining({ id: 3, precioBasePorNoche: 90000, activo: false }));
  });

  it('desactiva solo después de confirmar y muestra el nuevo estado', () => {
    servicio.desactivar.and.returnValue(of(true));
    servicio.obtener.and.returnValue(of({ ...suite, activo: false }));
    componente.prepararEstado(suite);
    expect(servicio.desactivar).not.toHaveBeenCalled();
    componente.confirmarEstado();
    expect(servicio.desactivar).toHaveBeenCalledOnceWith(3);
    expect(componente.tipos[0].activo).toBeFalse();
    expect(componente.accion).toBeNull();
  });

  it('reactiva modificando la versión actual con activo en verdadero', () => {
    const inactivo = { ...suite, activo: false };
    servicio.obtener.and.returnValue(of(inactivo));
    servicio.modificar.and.returnValue(of(suite));
    componente.prepararEstado(inactivo);
    componente.confirmarEstado();
    expect(servicio.modificar).toHaveBeenCalledOnceWith({ ...inactivo, activo: true });
    expect(componente.tipos[0].activo).toBeTrue();
  });

  it('muestra el error del servidor cuando el nombre ya existe', () => {
    servicio.insertar.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 409, error: { error: 'Ya existe un registro con ese nombre.' }
    })));
    componente.nuevoTipo();
    llenarValido();
    componente.guardar();
    expect(componente.error).toContain('Ya existe');
  });
});
