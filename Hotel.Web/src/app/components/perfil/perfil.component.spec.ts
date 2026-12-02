import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { IPerfil } from '../../modelo/perfil';
import { AutenticacionService } from '../../services/autenticacion.service';
import { PerfilService } from '../../services/perfil.service';
import { PerfilComponent } from './perfil.component';

describe('PerfilComponent', () => {
  let servicio: jasmine.SpyObj<PerfilService>;
  let autenticacion: jasmine.SpyObj<AutenticacionService>;
  let componente: PerfilComponent;

  function perfilDePersonal(): IPerfil {
    return {
      usuarioId: 10,
      clienteId: null,
      nombreUsuario: 'recepcion',
      tipoIdentificacionId: 1,
      numeroIdentificacion: '123456789',
      nombres: 'Persona',
      apellidos: 'Prueba',
      email: 'persona@example.test',
      telefono: null,
      nacionalidad: null,
      fechaNacimiento: null,
      preferencias: null,
      usuarioRowVersion: 'AAAAAAAAAAE=',
      clienteRowVersion: null
    };
  }

  beforeEach(() => {
    servicio = jasmine.createSpyObj<PerfilService>('PerfilService', ['obtener', 'actualizar', 'cambiarContrasena']);
    autenticacion = jasmine.createSpyObj<AutenticacionService>('AutenticacionService', ['finalizarSesion']);
    servicio.obtener.and.returnValue(of(perfilDePersonal()));
    servicio.actualizar.and.returnValue(of(perfilDePersonal()));
    servicio.cambiarContrasena.and.returnValue(of(true));
    TestBed.configureTestingModule({
      imports: [PerfilComponent],
      providers: [
        { provide: PerfilService, useValue: servicio },
        { provide: AutenticacionService, useValue: autenticacion }
      ]
    });
    const fixture = TestBed.createComponent(PerfilComponent);
    componente = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('envía la versión original de la cuenta y excluye datos de cliente para personal', () => {
    componente.formulario.patchValue({
      nombres: ' Persona editada ',
      nacionalidad: 'Dato manipulado',
      preferencias: 'Dato manipulado'
    });
    componente.guardarPerfil();

    expect(servicio.actualizar).toHaveBeenCalledWith({
      nombres: 'Persona editada',
      apellidos: 'Prueba',
      email: 'persona@example.test',
      telefono: null,
      nacionalidad: null,
      fechaNacimiento: null,
      preferencias: null,
      usuarioRowVersion: 'AAAAAAAAAAE=',
      clienteRowVersion: null
    });
    expect(autenticacion.finalizarSesion).toHaveBeenCalledWith(false);
    expect(componente.requiereReingreso).toBeTrue();
  });

  it('conserva ambas versiones cuando el perfil está vinculado a un cliente', () => {
    servicio.obtener.and.returnValue(of({
      ...perfilDePersonal(),
      clienteId: 12,
      clienteRowVersion: 'AAAAAAAAAAI=',
      nacionalidad: 'Costarricense'
    }));
    componente.cargarPerfil();
    componente.formulario.patchValue({ fechaNacimiento: '2000-05-15', preferencias: ' Vista al jardín ' });
    componente.guardarPerfil();

    expect(servicio.actualizar.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({
      nacionalidad: 'Costarricense',
      fechaNacimiento: '2000-05-15',
      preferencias: 'Vista al jardín',
      usuarioRowVersion: 'AAAAAAAAAAE=',
      clienteRowVersion: 'AAAAAAAAAAI='
    }));
  });

  it('un conflicto impide repetir la escritura hasta recargar la versión actual', () => {
    servicio.actualizar.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409 })));
    componente.guardarPerfil();
    componente.guardarPerfil();
    expect(servicio.actualizar).toHaveBeenCalledTimes(1);
    expect(componente.conflicto).toBeTrue();

    servicio.obtener.and.returnValue(of({ ...perfilDePersonal(), usuarioRowVersion: 'AAAAAAAAAAM=' }));
    componente.cargarPerfil();
    servicio.actualizar.and.returnValue(of(perfilDePersonal()));
    componente.guardarPerfil();
    expect(servicio.actualizar.calls.mostRecent().args[0].usuarioRowVersion).toBe('AAAAAAAAAAM=');
  });

  it('rechaza nombres vacíos y fecha de nacimiento futura antes de enviar cambios', () => {
    componente.formulario.patchValue({ nombres: '   ' });
    componente.guardarPerfil();
    expect(servicio.actualizar).not.toHaveBeenCalled();

    componente.formulario.patchValue({ nombres: 'Persona', fechaNacimiento: '2999-01-01' });
    componente.guardarPerfil();
    expect(servicio.actualizar).not.toHaveBeenCalled();
  });

  it('no cambia la contraseña cuando la confirmación es distinta', () => {
    componente.formularioContrasena.setValue({
      contrasenaActual: 'anterior de prueba',
      nuevaContrasena: 'nueva de prueba 123',
      confirmacion: 'otra de prueba 123'
    });
    componente.cambiarContrasena();
    expect(servicio.cambiarContrasena).not.toHaveBeenCalled();
  });

  it('respeta los espacios de las contraseñas, limpia el formulario y termina la sesión local', () => {
    componente.formularioContrasena.setValue({
      contrasenaActual: '  anterior de prueba  ',
      nuevaContrasena: '  nueva de prueba 123  ',
      confirmacion: '  nueva de prueba 123  '
    });
    componente.cambiarContrasena();
    expect(servicio.cambiarContrasena).toHaveBeenCalledWith({
      contrasenaActual: '  anterior de prueba  ',
      nuevaContrasena: '  nueva de prueba 123  '
    });
    expect(componente.formularioContrasena.getRawValue().nuevaContrasena).toBe('');
    expect(autenticacion.finalizarSesion).toHaveBeenCalledWith(false);
  });
});
