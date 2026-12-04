import { Location } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { of, throwError } from 'rxjs';
import { AutenticacionService } from '../../services/autenticacion.service';
import { ContrasenaService } from '../../services/contrasena.service';
import { RestablecerContrasenaComponent } from './restablecer-contrasena.component';

describe('RestablecerContrasenaComponent', () => {
  let componente: RestablecerContrasenaComponent;
  let servicio: jasmine.SpyObj<ContrasenaService>;
  let ubicacion: jasmine.SpyObj<Location>;
  let autenticacion: jasmine.SpyObj<AutenticacionService>;
  const token = 'c'.repeat(86);

  function crear(fragmento: string | null): void {
    servicio = jasmine.createSpyObj<ContrasenaService>('ContrasenaService', ['restablecer']);
    ubicacion = jasmine.createSpyObj<Location>('Location', ['path', 'replaceState']);
    ubicacion.path.and.returnValue('/restablecer-contrasena');
    autenticacion = jasmine.createSpyObj<AutenticacionService>('AutenticacionService', ['finalizarSesion']);
    TestBed.configureTestingModule({
      providers: [
        { provide: ContrasenaService, useValue: servicio },
        { provide: AutenticacionService, useValue: autenticacion },
        { provide: ActivatedRoute, useValue: { snapshot: { fragment: fragmento } } },
        { provide: Location, useValue: ubicacion }
      ]
    });
    componente = TestBed.runInInjectionContext(() => new RestablecerContrasenaComponent());
    componente.ngOnInit();
  }

  it('retira el token del historial antes de cualquier solicitud', () => {
    crear(`token=${token}`);
    expect(ubicacion.replaceState).toHaveBeenCalledOnceWith('/restablecer-contrasena');
    expect(componente.enlaceValido).toBeTrue();
    expect(servicio.restablecer).not.toHaveBeenCalled();
  });

  it('rechaza un enlace sin token o con un formato inválido', () => {
    crear(null);
    componente.restablecer();
    expect(componente.enlaceValido).toBeFalse();
    expect(componente.error).toContain('no es válido');
    TestBed.resetTestingModule();
    crear('token=token%20con%20espacios');
    componente.restablecer();
    expect(componente.enlaceValido).toBeFalse();
    expect(servicio.restablecer).not.toHaveBeenCalled();
  });

  it('no envía una contraseña corta o con confirmación diferente', () => {
    crear(`token=${token}`);
    componente.formulario.setValue({ nuevaContrasena: 'corta', confirmacion: 'corta' });
    componente.restablecer();
    componente.formulario.setValue({ nuevaContrasena: 'UnaContraseñaDistinta', confirmacion: 'OtraContraseñaDistinta' });
    componente.restablecer();
    expect(servicio.restablecer).not.toHaveBeenCalled();
  });

  it('cambia la contraseña, cierra la sesión local y no permite reutilizar el enlace', () => {
    crear(`token=${token}`);
    servicio.restablecer.and.returnValue(of(true));
    componente.formulario.setValue({ nuevaContrasena: 'UnaContraseñaPrueba', confirmacion: 'UnaContraseñaPrueba' });
    componente.restablecer();
    expect(servicio.restablecer).toHaveBeenCalledOnceWith({ token, nuevaContrasena: 'UnaContraseñaPrueba' });
    expect(componente.completado).toBeTrue();
    expect(componente.formulario.controls.nuevaContrasena.value).toBe('');
    expect(autenticacion.finalizarSesion).toHaveBeenCalledOnceWith(false);
    componente.restablecer();
    expect(servicio.restablecer).toHaveBeenCalledTimes(1);
  });

  it('muestra el rechazo del servidor y limpia las contraseñas', () => {
    crear(`token=${token}`);
    servicio.restablecer.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 400, error: { error: 'El enlace de recuperación no es válido o ya venció.' }
    })));
    componente.formulario.setValue({ nuevaContrasena: 'UnaContraseñaPrueba', confirmacion: 'UnaContraseñaPrueba' });
    componente.restablecer();
    expect(componente.error).toContain('ya venció');
    expect(componente.formulario.controls.nuevaContrasena.value).toBe('');
    expect(componente.completado).toBeFalse();
  });
});
