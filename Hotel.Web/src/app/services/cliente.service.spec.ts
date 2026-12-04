import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../environments/environment';
import { IDatosCliente } from '../modelo/cliente';
import { ClienteService } from './cliente.service';

describe('ClienteService', () => {
  let servicio: ClienteService;
  let http: HttpTestingController;
  const url = `${environment.apiUrl}/Cliente`;
  const datos: IDatosCliente = {
    id: 0, tipoIdentificacionId: 1, numeroIdentificacion: '1-0101-0101', nombres: 'Ana', apellidos: 'Mora',
    nacionalidad: null, email: 'ana@correo.com', telefono: null, fechaNacimiento: null,
    preferencias: null, descuentoId: null, rowVersion: ''
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    servicio = TestBed.inject(ClienteService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lista por página', () => {
    servicio.listar(2, 20).subscribe();
    const solicitud = http.expectOne(peticion => peticion.url === `${url}/Listar`);
    expect(solicitud.request.params.get('pagina')).toBe('2');
    expect(solicitud.request.params.get('tamanoPagina')).toBe('20');
    solicitud.flush({ success: true, data: [], error: '', estadoHttp: 200 });
  });

  it('busca enviando el texto como parámetro', () => {
    servicio.buscar('Mora').subscribe();
    const solicitud = http.expectOne(peticion => peticion.url === `${url}/Buscar`);
    expect(solicitud.request.params.get('texto')).toBe('Mora');
    solicitud.flush({ success: true, data: [], error: '', estadoHttp: 200 });
  });

  it('inserta con POST y modifica con PUT enviando los datos en el cuerpo', () => {
    servicio.insertar(datos).subscribe();
    const insertar = http.expectOne(`${url}/Insertar`);
    expect(insertar.request.method).toBe('POST');
    expect(insertar.request.body).toEqual(datos);
    insertar.flush({ success: true, data: { ...datos, id: 5 }, error: '', estadoHttp: 201 });

    servicio.modificar({ ...datos, id: 5, rowVersion: 'AAAAAAAAB9E=' }).subscribe();
    const modificar = http.expectOne(`${url}/Modificar`);
    expect(modificar.request.method).toBe('PUT');
    expect(modificar.request.body.rowVersion).toBe('AAAAAAAAB9E=');
    modificar.flush({ success: true, data: { ...datos, id: 5 }, error: '', estadoHttp: 200 });
  });
});
