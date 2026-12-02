import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../environments/environment';
import { InvitacionService } from './invitacion.service';

describe('InvitacionService', () => {
  let servicio: InvitacionService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    servicio = TestBed.inject(InvitacionService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('envía el token y la nueva contraseña solamente en el cuerpo del POST', () => {
    const token = 'a'.repeat(86);
    servicio.aceptar({ token, nuevaContrasena: 'UnaContraseñaPrueba' }).subscribe();
    const solicitud = http.expectOne(`${environment.apiUrl}/Invitacion/Aceptar`);
    expect(solicitud.request.method).toBe('POST');
    expect(solicitud.request.body).toEqual({ token, nuevaContrasena: 'UnaContraseñaPrueba' });
    expect(solicitud.request.urlWithParams).not.toContain(token);
    expect(solicitud.request.headers.has('Authorization')).toBeFalse();
    solicitud.flush({ success: true, data: true, error: '', estadoHttp: 200 });
  });

  it('reenvía por identificador de cuenta sin exponer un token de invitación', () => {
    servicio.reenviar(7).subscribe();
    const solicitud = http.expectOne(`${environment.apiUrl}/Invitacion/Reenviar/7`);
    expect(solicitud.request.method).toBe('POST');
    expect(solicitud.request.body).toEqual({});
    solicitud.flush({ success: true, data: true, error: '', estadoHttp: 200 });
  });
});
