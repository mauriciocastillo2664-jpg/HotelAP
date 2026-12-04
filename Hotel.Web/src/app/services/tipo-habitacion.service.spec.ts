import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../environments/environment';
import { ITipoHabitacion } from '../modelo/tipo-habitacion';
import { TipoHabitacionService } from './tipo-habitacion.service';

describe('TipoHabitacionService', () => {
  let servicio: TipoHabitacionService;
  let http: HttpTestingController;
  const url = `${environment.apiUrl}/TipoHabitacion`;
  const tipo: ITipoHabitacion = {
    id: 0, nombre: 'Suite Junior', descripcion: null, capacidadAdultos: 2, capacidadNinos: 1,
    precioBasePorNoche: 65000, personasIncluidas: 2, cargoPersonaAdicional: 12000, activo: true
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    servicio = TestBed.inject(TipoHabitacionService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lista hasta 100 tipos en una sola consulta', () => {
    servicio.listar().subscribe();
    const solicitud = http.expectOne(peticion => peticion.url === `${url}/Listar`);
    expect(solicitud.request.params.get('tamanoPagina')).toBe('100');
    solicitud.flush({ success: true, data: [], error: '', estadoHttp: 200 });
  });

  it('crea con POST, modifica con PUT y desactiva con DELETE', () => {
    servicio.insertar(tipo).subscribe();
    const crear = http.expectOne(`${url}/Insertar`);
    expect(crear.request.method).toBe('POST');
    expect(crear.request.body).toEqual(tipo);
    crear.flush({ success: true, data: { ...tipo, id: 6 }, error: '', estadoHttp: 201 });

    servicio.modificar({ ...tipo, id: 6 }).subscribe();
    const modificar = http.expectOne(`${url}/Modificar`);
    expect(modificar.request.method).toBe('PUT');
    modificar.flush({ success: true, data: { ...tipo, id: 6 }, error: '', estadoHttp: 200 });

    servicio.desactivar(6).subscribe();
    const desactivar = http.expectOne(`${url}/Eliminar/6`);
    expect(desactivar.request.method).toBe('DELETE');
    desactivar.flush({ success: true, data: true, error: '', estadoHttp: 200 });
  });
});
