import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../environments/environment';
import { ContrasenaService } from './contrasena.service';

describe('ContrasenaService', () => {
  let servicio: ContrasenaService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    servicio = TestBed.inject(ContrasenaService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('solicita la recuperación enviando el identificador en el cuerpo del POST', () => {
    servicio.solicitarRecuperacion({ identificador: 'recepcion' }).subscribe();
    const solicitud = http.expectOne(`${environment.apiUrl}/Contrasena/SolicitarRecuperacion`);
    expect(solicitud.request.method).toBe('POST');
    expect(solicitud.request.body).toEqual({ identificador: 'recepcion' });
    solicitud.flush({ success: true, data: true, error: '', estadoHttp: 200 });
  });

  it('restablece enviando el token solamente en el cuerpo y nunca en la dirección', () => {
    const token = 'b'.repeat(86);
    servicio.restablecer({ token, nuevaContrasena: 'UnaContraseñaPrueba' }).subscribe();
    const solicitud = http.expectOne(`${environment.apiUrl}/Contrasena/Restablecer`);
    expect(solicitud.request.method).toBe('POST');
    expect(solicitud.request.body).toEqual({ token, nuevaContrasena: 'UnaContraseñaPrueba' });
    expect(solicitud.request.urlWithParams).not.toContain(token);
    solicitud.flush({ success: true, data: true, error: '', estadoHttp: 200 });
  });
});
