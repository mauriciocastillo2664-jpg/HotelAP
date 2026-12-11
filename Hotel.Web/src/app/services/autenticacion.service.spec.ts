import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { environment } from '../../environments/environment';
import { IRespuesta, ISesionAutenticada } from '../modelo/autenticacion';
import { AutenticacionService } from './autenticacion.service';

describe('AutenticacionService', () => {
  let servicio: AutenticacionService;
  let http: HttpTestingController;
  let router: jasmine.SpyObj<Router>;

  function crearSesion(sufijo = 'inicial'): ISesionAutenticada {
    return {
      accessToken: `access-${sufijo}`,
      accessTokenExpiraUtc: new Date(Date.now() + 300000).toISOString(),
      refreshToken: `refresh-${sufijo}`,
      refreshTokenExpiraUtc: new Date(Date.now() + 86400000).toISOString(),
      usuario: {
        id: 1,
        nombreUsuario: 'recepcion',
        email: 'recepcion@example.com',
        nombres: 'Persona',
        apellidos: 'Prueba',
        clienteId: null,
        roles: ['Recepcionista'],
        permisos: ['Habitaciones.Leer']
      }
    };
  }

  function respuesta(sesion: ISesionAutenticada): IRespuesta<ISesionAutenticada> {
    return { success: true, data: sesion, error: '', estadoHttp: 200 };
  }

  function iniciarSesion(sesion = crearSesion()): void {
    servicio.login('recepcion', 'clave de prueba').subscribe();
    http.expectOne(`${environment.apiUrl}/Autenticacion/Login`).flush(respuesta(sesion));
  }

  beforeEach(() => {
    router = jasmine.createSpyObj<Router>('Router', ['navigateByUrl']);
    router.navigateByUrl.and.resolveTo(true);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Router, useValue: router }
      ]
    });
    servicio = TestBed.inject(AutenticacionService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('inicia sin sesión y conserva las credenciales únicamente en memoria', () => {
    const guardarLocal = spyOn(localStorage, 'setItem');
    const guardarTemporal = spyOn(sessionStorage, 'setItem');
    expect(servicio.autenticado()).toBeFalse();

    servicio.login(' recepcion ', '  clave con espacios  ').subscribe();
    const solicitud = http.expectOne(`${environment.apiUrl}/Autenticacion/Login`);
    expect(solicitud.request.body).toEqual({
      identificador: 'recepcion',
      contrasena: '  clave con espacios  '
    });
    solicitud.flush(respuesta(crearSesion()));

    expect(servicio.autenticado()).toBeTrue();
    expect(servicio.tienePermiso('Habitaciones.Leer')).toBeTrue();
    expect(servicio.tienePermiso('Usuarios.Gestionar')).toBeFalse();
    expect(guardarLocal).not.toHaveBeenCalled();
    expect(guardarTemporal).not.toHaveBeenCalled();
  });

  it('mantiene la sesión vacía cuando el servidor rechaza el login', () => {
    let estado = 0;
    servicio.login('recepcion', 'incorrecta').subscribe({ error: error => estado = error.status });
    http.expectOne(`${environment.apiUrl}/Autenticacion/Login`).flush(
      { success: false, data: null, error: 'Credenciales inválidas.', estadoHttp: 401 },
      { status: 401, statusText: 'Unauthorized' }
    );
    expect(estado).toBe(401);
    expect(servicio.autenticado()).toBeFalse();
    expect(servicio.obtenerAccessToken()).toBeNull();
  });

  it('no deja entrar a cuentas de cliente y revoca la sesión que emitió el servidor', () => {
    const cliente = crearSesion('cliente');
    cliente.usuario = { ...cliente.usuario, clienteId: 7, roles: ['Huesped'], permisos: ['Perfil.Propio'] };
    let error: { status: number; error: { error: string } } | null = null;
    servicio.login('maria.lopez', 'clave de prueba').subscribe({ error: valor => error = valor });
    http.expectOne(`${environment.apiUrl}/Autenticacion/Login`).flush(respuesta(cliente));
    const salida = http.expectOne(`${environment.apiUrl}/Autenticacion/Logout`);
    expect(salida.request.body).toEqual({ refreshToken: 'refresh-cliente' });
    salida.flush({ success: true, data: true, error: '', estadoHttp: 200 });
    expect(error!.status).toBe(403);
    expect(error!.error.error).toContain('aplicación móvil');
    expect(servicio.autenticado()).toBeFalse();
  });

  it('comparte una única renovación entre solicitudes concurrentes', () => {
    const vencida = crearSesion();
    vencida.accessTokenExpiraUtc = new Date(Date.now() - 1000).toISOString();
    iniciarSesion(vencida);
    const tokens: string[] = [];
    servicio.obtenerTokenVigente().subscribe(token => tokens.push(token));
    servicio.obtenerTokenVigente().subscribe(token => tokens.push(token));

    const solicitudes = http.match(`${environment.apiUrl}/Autenticacion/Renovar`);
    expect(solicitudes.length).toBe(1);
    expect(solicitudes[0].request.body).toEqual({ refreshToken: 'refresh-inicial' });
    solicitudes[0].flush(respuesta(crearSesion('renovada')));

    expect(tokens).toEqual(['access-renovada', 'access-renovada']);
    expect(servicio.obtenerAccessToken()).toBe('access-renovada');
  });

  it('espera la renovación pendiente y revoca el refresh más reciente al salir', () => {
    iniciarSesion();
    servicio.renovarSesion().subscribe();
    let termino = false;
    servicio.cerrarSesion().subscribe(() => termino = true);
    http.expectNone(`${environment.apiUrl}/Autenticacion/Logout`);
    http.expectOne(`${environment.apiUrl}/Autenticacion/Renovar`)
      .flush(respuesta(crearSesion('renovada')));

    const logout = http.expectOne(`${environment.apiUrl}/Autenticacion/Logout`);
    expect(logout.request.body).toEqual({ refreshToken: 'refresh-renovada' });
    logout.flush({ success: true, data: true, error: '', estadoHttp: 200 });
    expect(termino).toBeTrue();
    expect(servicio.autenticado()).toBeFalse();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/login');
  });

  it('limpia la sesión cuando la renovación es rechazada', () => {
    iniciarSesion();
    let fallo = false;
    servicio.renovarSesion().subscribe({ error: () => fallo = true });
    http.expectOne(`${environment.apiUrl}/Autenticacion/Renovar`).flush(
      {}, { status: 401, statusText: 'Unauthorized' }
    );
    expect(fallo).toBeTrue();
    expect(servicio.autenticado()).toBeFalse();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/login');
  });

  it('no restaura una sesión con una respuesta tardía posterior al cierre', () => {
    servicio.login('recepcion', 'clave').subscribe();
    const login = http.expectOne(`${environment.apiUrl}/Autenticacion/Login`);
    servicio.finalizarSesion();
    login.flush(respuesta(crearSesion()));
    expect(servicio.autenticado()).toBeFalse();
  });
});
