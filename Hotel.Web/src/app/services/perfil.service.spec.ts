import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../environments/environment';
import { IActualizarPerfil, IPerfil } from '../modelo/perfil';
import { PerfilService } from './perfil.service';

describe('PerfilService', () => {
  let servicio: PerfilService;
  let http: HttpTestingController;

  const perfil: IPerfil = {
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

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });
    servicio = TestBed.inject(PerfilService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('consulta el perfil propio sin enviar un identificador de usuario', () => {
    let resultado: IPerfil | undefined;
    servicio.obtener().subscribe(datos => resultado = datos);
    const solicitud = http.expectOne(`${environment.apiUrl}/Perfil`);
    expect(solicitud.request.method).toBe('GET');
    expect(solicitud.request.params.keys()).toEqual([]);
    solicitud.flush({ success: true, data: perfil, error: '', estadoHttp: 200 });
    expect(resultado).toEqual(perfil);
  });

  it('envía exclusivamente el DTO permitido y conserva la versión Base64', () => {
    const datos: IActualizarPerfil = {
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
    servicio.actualizar(datos).subscribe();
    const solicitud = http.expectOne(`${environment.apiUrl}/Perfil`);
    expect(solicitud.request.method).toBe('PUT');
    expect(solicitud.request.body).toEqual(datos);
    expect(solicitud.request.body.usuarioId).toBeUndefined();
    expect(solicitud.request.body.nombreUsuario).toBeUndefined();
    expect(solicitud.request.body.numeroIdentificacion).toBeUndefined();
    expect(solicitud.request.body.usuarioRowVersion).toBe('AAAAAAAAAAE=');
    solicitud.flush({ success: true, data: perfil, error: '', estadoHttp: 200 });
  });

  it('envía contraseña actual y nueva sin incluir la confirmación de la interfaz', () => {
    servicio.cambiarContrasena({
      contrasenaActual: 'anterior de prueba',
      nuevaContrasena: 'nueva de prueba 123'
    }).subscribe();
    const solicitud = http.expectOne(`${environment.apiUrl}/Contrasena/Cambiar`);
    expect(solicitud.request.method).toBe('POST');
    expect(solicitud.request.body).toEqual({
      contrasenaActual: 'anterior de prueba',
      nuevaContrasena: 'nueva de prueba 123'
    });
    solicitud.flush({ success: true, data: true, error: '', estadoHttp: 200 });
  });

  it('conserva el estado 409 de la API para que la pantalla exija recargar', () => {
    let estado: number | undefined;
    servicio.actualizar({
      nombres: 'Persona',
      apellidos: 'Prueba',
      email: 'persona@example.test',
      telefono: null,
      nacionalidad: null,
      fechaNacimiento: null,
      preferencias: null,
      usuarioRowVersion: 'AAAAAAAAAAE=',
      clienteRowVersion: null
    }).subscribe({ error: error => estado = error.status });
    http.expectOne(`${environment.apiUrl}/Perfil`).flush(
      { success: false, data: null, error: 'El perfil fue modificado.', estadoHttp: 409 },
      { status: 409, statusText: 'Conflict' }
    );
    expect(estado).toBe(409);
  });
});
