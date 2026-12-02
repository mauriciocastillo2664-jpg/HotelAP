import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../environments/environment';
import { ICrearUsuario, IModificarUsuario } from '../modelo/usuario';
import { UsuarioService } from './usuario.service';

describe('UsuarioService', () => {
  let servicio: UsuarioService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });
    servicio = TestBed.inject(UsuarioService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('solicita la página indicada sin inventar totales de registros', () => {
    let resultado: unknown;
    servicio.listar(3, 20).subscribe(datos => resultado = datos);
    const solicitud = http.expectOne(peticion => peticion.url === `${environment.apiUrl}/Usuario`);
    expect(solicitud.request.params.get('pagina')).toBe('3');
    expect(solicitud.request.params.get('tamanoPagina')).toBe('20');
    solicitud.flush({ success: true, data: [], error: '', estadoHttp: 200 });
    expect(resultado).toEqual([]);
  });

  it('solicita invitación sin enviar ni generar una contraseña inicial', () => {
    const datos: ICrearUsuario = {
      tipoIdentificacionId: 1,
      numeroIdentificacion: '123456789',
      nombreUsuario: 'cocina',
      email: 'cocina@example.test',
      nombres: 'Cuenta',
      apellidos: 'Cocina',
      telefono: null,
      clienteId: null,
      enviarInvitacion: true
    };
    servicio.insertar(datos).subscribe();
    const solicitud = http.expectOne(`${environment.apiUrl}/Usuario`);
    expect(solicitud.request.method).toBe('POST');
    expect(solicitud.request.body).toEqual(datos);
    expect(solicitud.request.body.contrasena).toBeUndefined();
    expect(solicitud.request.body.enviarInvitacion).toBeTrue();
    expect(solicitud.request.body.roles).toBeUndefined();
    solicitud.flush({ success: true, data: { id: 5 }, error: '', estadoHttp: 201 });
  });

  it('conserva las dos versiones de concurrencia al modificar una cuenta vinculada', () => {
    const datos: IModificarUsuario = {
      tipoIdentificacionId: 1,
      numeroIdentificacion: '123456789',
      nombreUsuario: 'huesped',
      email: 'huesped@example.test',
      nombres: 'Cuenta',
      apellidos: 'Huésped',
      telefono: null,
      clienteId: 7,
      rowVersion: 'AAAAAAAAAAE=',
      clienteRowVersion: 'AAAAAAAAAAI='
    };
    servicio.modificar(5, datos).subscribe();
    const solicitud = http.expectOne(`${environment.apiUrl}/Usuario/5`);
    expect(solicitud.request.method).toBe('PUT');
    expect(solicitud.request.body.rowVersion).toBe(datos.rowVersion);
    expect(solicitud.request.body.clienteRowVersion).toBe(datos.clienteRowVersion);
    expect(solicitud.request.body.contrasena).toBeUndefined();
    solicitud.flush({ success: true, data: { id: 5 }, error: '', estadoHttp: 200 });
  });

  it('usa operaciones separadas para asignar roles y cambiar estados', () => {
    servicio.asignarRol(5, 3).subscribe();
    const asignar = http.expectOne(`${environment.apiUrl}/Usuario/5/roles/3`);
    expect(asignar.request.method).toBe('POST');
    asignar.flush({ success: true, data: true, error: '', estadoHttp: 200 });

    servicio.quitarRol(5, 3).subscribe();
    const quitar = http.expectOne(`${environment.apiUrl}/Usuario/5/roles/3`);
    expect(quitar.request.method).toBe('DELETE');
    quitar.flush({ success: true, data: true, error: '', estadoHttp: 200 });

    servicio.cambiarEstado(5, 2).subscribe();
    const cambiar = http.expectOne(`${environment.apiUrl}/Usuario/5/estado/2`);
    expect(cambiar.request.method).toBe('PATCH');
    cambiar.flush({ success: true, data: true, error: '', estadoHttp: 200 });
  });

  it('recorre todas las páginas de los tipos de identificación', () => {
    let cantidad = 0;
    servicio.listarTiposIdentificacion().subscribe(datos => cantidad = datos.length);
    const primera = http.expectOne(peticion => peticion.url.endsWith('/TipoIdentificacion/Listar'));
    expect(primera.request.params.get('pagina')).toBe('1');
    primera.flush({
      success: true,
      data: Array.from({ length: 100 }, (_, indice) => ({ id: indice + 1, nombre: `Tipo ${indice + 1}`, activo: true })),
      error: '',
      estadoHttp: 200
    });
    const segunda = http.expectOne(peticion => peticion.url.endsWith('/TipoIdentificacion/Listar'));
    expect(segunda.request.params.get('pagina')).toBe('2');
    segunda.flush({ success: true, data: [], error: '', estadoHttp: 200 });
    expect(cantidad).toBe(100);
  });
});
