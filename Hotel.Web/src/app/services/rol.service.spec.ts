import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../environments/environment';
import { IPermiso, IRol } from '../modelo/rol';
import { RolService } from './rol.service';

describe('RolService', () => {
  let servicio: RolService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });
    servicio = TestBed.inject(RolService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('recorre todas las páginas del catálogo de permisos sin truncarlo', () => {
    const primeraPagina: IPermiso[] = Array.from({ length: 100 }, (_, indice) => ({
      id: indice + 1,
      codigo: `Permiso.${indice + 1}`,
      descripcion: null
    }));
    let encontrados: IPermiso[] = [];
    servicio.listarTodosPermisos().subscribe(datos => encontrados = datos);

    const primeraSolicitud = http.expectOne(solicitud => {
      return solicitud.url === `${environment.apiUrl}/Permiso` && solicitud.params.get('pagina') === '1';
    });
    expect(primeraSolicitud.request.params.get('tamanoPagina')).toBe('100');
    primeraSolicitud.flush({ success: true, data: primeraPagina, error: '', estadoHttp: 200 });

    const segundaSolicitud = http.expectOne(solicitud => {
      return solicitud.url === `${environment.apiUrl}/Permiso` && solicitud.params.get('pagina') === '2';
    });
    segundaSolicitud.flush({
      success: true,
      data: [{ id: 101, codigo: 'Permiso.101', descripcion: 'Último permiso' }],
      error: '',
      estadoHttp: 200
    });

    expect(encontrados.length).toBe(101);
    expect(encontrados[100].codigo).toBe('Permiso.101');
  });

  it('obtiene los permisos asignados al consultar el detalle de un rol', () => {
    const rol: IRol = {
      id: 4,
      nombre: 'PersonalCocina',
      descripcion: 'Preparación de pedidos',
      permisos: [{ id: 9, codigo: 'Pedidos.Gestionar', descripcion: null }]
    };
    let encontrado: IRol | undefined;
    servicio.obtenerRol(4).subscribe(datos => encontrado = datos);
    http.expectOne(`${environment.apiUrl}/Rol/4`)
      .flush({ success: true, data: rol, error: '', estadoHttp: 200 });
    expect(encontrado?.permisos?.[0].codigo).toBe('Pedidos.Gestionar');
  });

  it('envía el retiro de un permiso al endpoint del rol seleccionado', () => {
    let confirmado = false;
    servicio.quitarPermiso(4, 9).subscribe(resultado => confirmado = resultado);
    const solicitud = http.expectOne(`${environment.apiUrl}/Rol/4/permisos/9`);
    expect(solicitud.request.method).toBe('DELETE');
    solicitud.flush({ success: true, data: true, error: '', estadoHttp: 200 });
    expect(confirmado).toBeTrue();
  });
});
