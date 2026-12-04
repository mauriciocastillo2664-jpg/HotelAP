import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { ContrasenaService } from '../../services/contrasena.service';
import { RecuperarContrasenaComponent } from './recuperar-contrasena.component';

describe('RecuperarContrasenaComponent', () => {
  let componente: RecuperarContrasenaComponent;
  let servicio: jasmine.SpyObj<ContrasenaService>;

  beforeEach(() => {
    servicio = jasmine.createSpyObj<ContrasenaService>('ContrasenaService', ['solicitarRecuperacion']);
    TestBed.configureTestingModule({ providers: [{ provide: ContrasenaService, useValue: servicio }] });
    componente = TestBed.runInInjectionContext(() => new RecuperarContrasenaComponent());
  });

  it('no envía la solicitud con el identificador vacío o solo con espacios', () => {
    componente.solicitar();
    componente.formulario.setValue({ identificador: '   ' });
    componente.solicitar();
    expect(servicio.solicitarRecuperacion).not.toHaveBeenCalled();
  });

  it('envía el identificador sin espacios y muestra el mensaje neutral', () => {
    servicio.solicitarRecuperacion.and.returnValue(of(true));
    componente.formulario.setValue({ identificador: '  recepcion  ' });
    componente.solicitar();
    expect(servicio.solicitarRecuperacion).toHaveBeenCalledOnceWith({ identificador: 'recepcion' });
    expect(componente.enviada).toBeTrue();
    expect(componente.formulario.controls.identificador.value).toBe('');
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
    expect(componente.enviada).toBeFalse();
  });
});
