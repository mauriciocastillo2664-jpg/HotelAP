import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { environment } from '../../environments/environment';
import { ISesionAutenticada } from '../modelo/autenticacion';
import { AutenticacionService } from '../services/autenticacion.service';
import { autenticacionInterceptor } from './autenticacion.interceptor';

describe('autenticacionInterceptor', () => {
  let cliente: HttpClient;
  let http: HttpTestingController;
  let autenticacion: AutenticacionService;

  function sesion(sufijo: string): ISesionAutenticada {
    return {
      accessToken: `access-${sufijo}`,
      accessTokenExpiraUtc: new Date(Date.now() + 300000).toISOString(),
      refreshToken: `refresh-${sufijo}`,
      refreshTokenExpiraUtc: new Date(Date.now() + 86400000).toISOString(),
      usuario: {
        id: 1,
        nombreUsuario: 'admin',
        email: 'admin@example.com',
        nombres: 'Persona',
        apellidos: 'Prueba',
        clienteId: null,
        roles: ['Admin'],
        permisos: ['Usuarios.Gestionar']
      }
    };
  }

  function respuesta(sufijo: string) {
    return { success: true, data: sesion(sufijo), error: '', estadoHttp: 200 };
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([autenticacionInterceptor])),
        provideHttpClientTesting(),
        { provide: Router, useValue: { navigateByUrl: jasmine.createSpy().and.resolveTo(true) } }
      ]
    });
    cliente = TestBed.inject(HttpClient);
    http = TestBed.inject(HttpTestingController);
    autenticacion = TestBed.inject(AutenticacionService);
    autenticacion.login('admin', 'contraseña prueba').subscribe();
    const login = http.expectOne(`${environment.apiUrl}/Autenticacion/Login`);
    expect(login.request.headers.has('Authorization')).toBeFalse();
    login.flush(respuesta('inicial'));
  });

  afterEach(() => http.verify());

  it('adjunta el access token solamente a solicitudes de la API propia', () => {
    cliente.get(`${environment.apiUrl}/Usuario`).subscribe();
    const propia = http.expectOne(`${environment.apiUrl}/Usuario`);
    expect(propia.request.headers.get('Authorization')).toBe('Bearer access-inicial');
    propia.flush([]);

    const externas = [
      'https://otro.example.com/api/Usuario',
      `${environment.apiUrl}.otro.example.com/Usuario`
    ];
    for (const url of externas) {
      cliente.get(url).subscribe();
      const externa = http.expectOne(url);
      expect(externa.request.headers.has('Authorization')).toBeFalse();
      externa.flush([]);
    }
  });

  it('propaga un 403 sin renovar ni cerrar la sesión', () => {
    let estado = 0;
    cliente.get(`${environment.apiUrl}/Usuario`).subscribe({ error: error => estado = error.status });
    http.expectOne(`${environment.apiUrl}/Usuario`).flush(
      {}, { status: 403, statusText: 'Forbidden' }
    );
    http.expectNone(`${environment.apiUrl}/Autenticacion/Renovar`);
    expect(estado).toBe(403);
    expect(autenticacion.autenticado()).toBeTrue();
  });

  it('renueva una vez ante dos 401 simultáneos y reintenta con el token nuevo', () => {
    let completadas = 0;
    cliente.get(`${environment.apiUrl}/Usuario`).subscribe(() => completadas++);
    cliente.get(`${environment.apiUrl}/Perfil`).subscribe(() => completadas++);
    const usuario = http.expectOne(`${environment.apiUrl}/Usuario`);
    const perfil = http.expectOne(`${environment.apiUrl}/Perfil`);
    usuario.flush({}, { status: 401, statusText: 'Unauthorized' });
    perfil.flush({}, { status: 401, statusText: 'Unauthorized' });

    const renovaciones = http.match(`${environment.apiUrl}/Autenticacion/Renovar`);
    expect(renovaciones.length).toBe(1);
    expect(renovaciones[0].request.headers.has('Authorization')).toBeFalse();
    renovaciones[0].flush(respuesta('renovada'));

    const reintentoUsuario = http.expectOne(`${environment.apiUrl}/Usuario`);
    const reintentoPerfil = http.expectOne(`${environment.apiUrl}/Perfil`);
    expect(reintentoUsuario.request.headers.get('Authorization')).toBe('Bearer access-renovada');
    expect(reintentoPerfil.request.headers.get('Authorization')).toBe('Bearer access-renovada');
    reintentoUsuario.flush([]);
    reintentoPerfil.flush({});
    expect(completadas).toBe(2);
  });

  it('cierra la sesión si el reintento también recibe 401', () => {
    let estado = 0;
    cliente.get(`${environment.apiUrl}/Perfil`).subscribe({ error: error => estado = error.status });
    http.expectOne(`${environment.apiUrl}/Perfil`).flush(
      {}, { status: 401, statusText: 'Unauthorized' }
    );
    http.expectOne(`${environment.apiUrl}/Autenticacion/Renovar`).flush(respuesta('renovada'));
    http.expectOne(`${environment.apiUrl}/Perfil`).flush(
      {}, { status: 401, statusText: 'Unauthorized' }
    );
    http.expectNone(`${environment.apiUrl}/Autenticacion/Renovar`);
    expect(estado).toBe(401);
    expect(autenticacion.autenticado()).toBeFalse();
  });
});
