import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { AutenticacionService } from '../../services/autenticacion.service';
import { ContrasenaService } from '../../services/contrasena.service';
import { RecuperarContrasenaComponent } from './recuperar-contrasena.component';

describe('RecuperarContrasenaComponent', () => {
  let componente: RecuperarContrasenaComponent;
  let servicio: jasmine.SpyObj<ContrasenaService>;
  let autenticacion: jasmine.SpyObj<AutenticacionService>;

  beforeEach(() => {
    servicio = jasmine.createSpyObj<ContrasenaService>('ContrasenaService', ['solicitarRecuperacion', 'restablecer']);
    autenticacion = jasmine.createSpyObj<AutenticacionService>('AutenticacionService', ['finalizarSesion']);
    TestBed.configureTestingModule({
      providers: [
        { provide: ContrasenaService, useValue: servicio },
        { provide: AutenticacionService, useValue: autenticacion }
      ]
    });
    componente = TestBed.runInInjectionContext(() => new RecuperarContrasenaComponent());
  });

  function pasarAlCodigo(): void {
    servicio.solicitarRecuperacion.and.returnValue(of(true));
    componente.formulario.setValue({ identificador: 'recepcion' });
    componente.solicitar();
  }

  it('no envía la solicitud con el identificador vacío o solo con espacios', () => {
    componente.solicitar();
    componente.formulario.setValue({ identificador: '   ' });
    componente.solicitar();
    expect(servicio.solicitarRecuperacion).not.toHaveBeenCalled();
  });

  it('envía el identificador sin espacios y pasa a pedir el código', () => {
    servicio.solicitarRecuperacion.and.returnValue(of(true));
    componente.formulario.setValue({ identificador: '  recepcion  ' });
    componente.solicitar();
    expect(servicio.solicitarRecuperacion).toHaveBeenCalledOnceWith({ identificador: 'recepcion' });
    expect(componente.paso).toBe('codigo');
    expect(componente.identificador).toBe('recepcion');
  });

  it('evita el doble envío mientras la solicitud está pendiente', () => {
    const pendiente = new Subject<boolean>();
    servicio.solicitarRecuperacion.and.returnValue(pendiente);
    componente.formulario.setValue({ identificador: 'recepcion' });
    componente.solicitar();
    componente.solicitar();
    expect(servicio.solicitarRecuperacion).toHaveBeenCalledTimes(1);
    pendiente.next(true);
    pendiente.complete();
    expect(componente.enviando).toBeFalse();
  });

  it('explica con claridad cuando el servidor no tiene configurado el correo', () => {
    servicio.solicitarRecuperacion.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 503, error: { error: 'El servicio de recuperación requiere configuración del servidor.' }
    })));
    componente.formulario.setValue({ identificador: 'recepcion' });
    componente.solicitar();
    expect(componente.error).toContain('todavía no está disponible');
    expect(componente.paso).toBe('solicitar');
  });

  it('no envía el código si no tiene 6 dígitos o las contraseñas no coinciden', () => {
    pasarAlCodigo();
    componente.formularioCodigo.setValue({ codigo: '12a45', nuevaContrasena: 'UnaContraseñaPrueba', confirmacion: 'UnaContraseñaPrueba' });
    componente.restablecer();
    componente.formularioCodigo.setValue({ codigo: '123456', nuevaContrasena: 'UnaContraseñaPrueba', confirmacion: 'OtraContraseña123' });
    componente.restablecer();
    expect(servicio.restablecer).not.toHaveBeenCalled();
  });

  it('cambia la contraseña con el código y cierra la sesión anterior', () => {
    pasarAlCodigo();
    servicio.restablecer.and.returnValue(of(true));
    componente.formularioCodigo.setValue({ codigo: '482913', nuevaContrasena: 'UnaContraseñaPrueba', confirmacion: 'UnaContraseñaPrueba' });
    componente.restablecer();
    expect(servicio.restablecer).toHaveBeenCalledOnceWith({
      identificador: 'recepcion', codigo: '482913', nuevaContrasena: 'UnaContraseñaPrueba'
    });
    expect(componente.paso).toBe('listo');
    expect(autenticacion.finalizarSesion).toHaveBeenCalledOnceWith(false);
  });

  it('con un código equivocado muestra el error y borra solo el código', () => {
    pasarAlCodigo();
    servicio.restablecer.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 400, error: { success: false, error: 'El código no es válido o ya venció.' }
    })));
    componente.formularioCodigo.setValue({ codigo: '000000', nuevaContrasena: 'UnaContraseñaPrueba', confirmacion: 'UnaContraseñaPrueba' });
    componente.restablecer();
    expect(componente.error).toContain('El código no es válido');
    expect(componente.paso).toBe('codigo');
    expect(componente.formularioCodigo.controls.codigo.value).toBe('');
    expect(componente.formularioCodigo.controls.nuevaContrasena.value).toBe('UnaContraseñaPrueba');
  });

  it('acepta el código pegado con espacios y avisa cuando falta algo', () => {
    pasarAlCodigo();
    servicio.restablecer.and.returnValue(of(true));
    componente.formularioCodigo.setValue({ codigo: '482 913', nuevaContrasena: 'Corta', confirmacion: 'Corta' });
    componente.restablecer();
    expect(servicio.restablecer).not.toHaveBeenCalled();
    expect(componente.error).toContain('Revise los campos');
    expect(componente.formularioCodigo.controls.codigo.value).toBe('482913');
    componente.formularioCodigo.patchValue({ nuevaContrasena: 'UnaContraseñaPrueba', confirmacion: 'UnaContraseñaPrueba' });
    componente.restablecer();
    expect(servicio.restablecer).toHaveBeenCalledOnceWith({
      identificador: 'recepcion', codigo: '482913', nuevaContrasena: 'UnaContraseñaPrueba'
    });
  });

  it('puede pedir otro código para la misma cuenta', () => {
    pasarAlCodigo();
    componente.reenviar();
    expect(servicio.solicitarRecuperacion).toHaveBeenCalledTimes(2);
    expect(servicio.solicitarRecuperacion.calls.mostRecent().args[0]).toEqual({ identificador: 'recepcion' });
    expect(componente.aviso).toContain('código nuevo');
  });
});
