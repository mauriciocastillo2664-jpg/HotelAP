import { Location } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { InvitacionService } from '../../services/invitacion.service';
import { AutenticacionService } from '../../services/autenticacion.service';
import { ActivarCuentaComponent } from './activar-cuenta.component';

describe('ActivarCuentaComponent', () => {
  let componente: ActivarCuentaComponent;
  let servicio: jasmine.SpyObj<InvitacionService>;
  let ubicacion: jasmine.SpyObj<Location>;
  let autenticacion: jasmine.SpyObj<AutenticacionService>;
  const token = 'a'.repeat(86);

  function crear(fragmento: string | null): void {
    servicio = jasmine.createSpyObj<InvitacionService>('InvitacionService', ['aceptar']);
    ubicacion = jasmine.createSpyObj<Location>('Location', ['path', 'replaceState']);
    ubicacion.path.and.returnValue('/activar-cuenta');
    autenticacion = jasmine.createSpyObj<AutenticacionService>('AutenticacionService', ['finalizarSesion']);
    TestBed.configureTestingModule({
      providers: [
        { provide: InvitacionService, useValue: servicio },
        { provide: AutenticacionService, useValue: autenticacion },
        { provide: ActivatedRoute, useValue: { snapshot: { fragment: fragmento } } },
        { provide: Location, useValue: ubicacion }
      ]
    });
    componente = TestBed.runInInjectionContext(() => new ActivarCuentaComponent());
    componente.ngOnInit();
  }

  it('retira el token del historial antes de realizar cualquier solicitud', () => {
    crear(`token=${token}`);
    expect(ubicacion.replaceState).toHaveBeenCalledOnceWith('/activar-cuenta');
    expect(componente.enlaceValido).toBeTrue();
    expect(servicio.aceptar).not.toHaveBeenCalled();
  });

  it('rechaza un enlace con más de un token', () => {
    crear(`token=${token}&token=${token}`);
    componente.activarCuenta();
    expect(componente.enlaceValido).toBeFalse();
    expect(componente.error).toContain('no es válido');
    expect(servicio.aceptar).not.toHaveBeenCalled();
  });

  it('rechaza una dirección sin token de invitación', () => {
    crear(null);
    componente.activarCuenta();
    expect(componente.enlaceValido).toBeFalse();
    expect(servicio.aceptar).not.toHaveBeenCalled();
  });

  it('rechaza un token con caracteres fuera del formato permitido', () => {
    crear('token=token%20con%20espacios');
    componente.activarCuenta();
    expect(componente.enlaceValido).toBeFalse();
    expect(servicio.aceptar).not.toHaveBeenCalled();
  });

  it('no envía una contraseña corta o con confirmación diferente', () => {
    crear(`token=${token}`);
    componente.formulario.setValue({ nuevaContrasena: 'corta', confirmacion: 'corta' });
    componente.activarCuenta();
    componente.formulario.setValue({ nuevaContrasena: 'UnaContraseñaDistinta', confirmacion: 'UnaConfirmacionDistinta' });
    componente.activarCuenta();
    expect(servicio.aceptar).not.toHaveBeenCalled();
  });

  it('conserva espacios, elimina la contraseña y no permite reutilizar el enlace tras el éxito', () => {
    crear(`token=${token}`);
    servicio.aceptar.and.returnValue(of(true));
    const contrasena = '  Contraseña con espacios  ';
    componente.formulario.setValue({ nuevaContrasena: contrasena, confirmacion: contrasena });
    componente.activarCuenta();
    expect(servicio.aceptar).toHaveBeenCalledOnceWith({ token, nuevaContrasena: contrasena });
    expect(componente.completada).toBeTrue();
    expect(componente.enlaceValido).toBeFalse();
    expect(componente.formulario.controls.nuevaContrasena.value).toBe('');
    expect(autenticacion.finalizarSesion).toHaveBeenCalledOnceWith(false);
    componente.activarCuenta();
    expect(servicio.aceptar).toHaveBeenCalledTimes(1);
  });

  it('evita el doble envío mientras la aceptación está pendiente', () => {
    crear(`token=${token}`);
    const pendiente = new Subject<boolean>();
    servicio.aceptar.and.returnValue(pendiente);
    componente.formulario.setValue({ nuevaContrasena: 'UnaContraseñaPrueba', confirmacion: 'UnaContraseñaPrueba' });
    componente.activarCuenta();
    componente.activarCuenta();
    expect(servicio.aceptar).toHaveBeenCalledTimes(1);
    pendiente.next(true);
    pendiente.complete();
    expect(componente.guardando).toBeFalse();
  });

  it('muestra el rechazo del servidor y limpia las contraseñas sin recuperar el fragmento', () => {
    crear(`token=${token}`);
    servicio.aceptar.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 400, error: { error: 'El enlace de invitación no es válido o ya venció.' }
    })));
    componente.formulario.setValue({ nuevaContrasena: 'UnaContraseñaPrueba', confirmacion: 'UnaContraseñaPrueba' });
    componente.activarCuenta();
    expect(componente.error).toContain('ya venció');
    expect(componente.formulario.controls.nuevaContrasena.value).toBe('');
    expect(ubicacion.replaceState).toHaveBeenCalledTimes(1);
    expect(componente.completada).toBeFalse();
  });
});
