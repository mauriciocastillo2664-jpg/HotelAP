import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../environments/environment';
import { IReservacion } from '../modelo/reservacion';
import { ReservacionService } from './reservacion.service';

describe('ReservacionService', () => {
  let servicio: ReservacionService;
  let http: HttpTestingController;
  const url = `${environment.apiUrl}/Reservacion`;

  function pagina(desde: number, cantidad: number): IReservacion[] {
    return Array.from({ length: cantidad }, (_, indice) => ({ id: desde + indice } as IReservacion));
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    servicio = TestBed.inject(ReservacionService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('listarTodas recorre las páginas hasta recibir una incompleta', () => {
    let resultado: IReservacion[] = [];
    servicio.listarTodas().subscribe(todas => resultado = todas);
    const primera = http.expectOne(peticion => peticion.url === url && peticion.params.get('pagina') === '1');
    expect(primera.request.params.get('tamanoPagina')).toBe('100');
    primera.flush({ success: true, data: pagina(1, 100), error: '', estadoHttp: 200 });
    http.expectOne(peticion => peticion.url === url && peticion.params.get('pagina') === '2')
      .flush({ success: true, data: pagina(101, 3), error: '', estadoHttp: 200 });
    expect(resultado.length).toBe(103);
    expect(resultado[102].id).toBe(103);
  });

  it('buscarDisponibilidad omite el tipo cuando no se indica', () => {
    servicio.buscarDisponibilidad({
      fechaInicio: '2026-12-14', fechaFin: '2026-12-16', cantidadAdultos: 2, cantidadNinos: 0, tipoHabitacionId: null
    }).subscribe();
    const solicitud = http.expectOne(peticion => peticion.url === `${url}/disponibilidad`);
    expect(solicitud.request.params.has('tipoHabitacionId')).toBeFalse();
    expect(solicitud.request.params.get('cantidadAdultos')).toBe('2');
    solicitud.flush({ success: true, data: [], error: '', estadoHttp: 200 });
  });

  it('cancelar envía el motivo como parámetro', () => {
    servicio.cancelar(3, 'Cambio de planes').subscribe();
    const solicitud = http.expectOne(peticion => peticion.url === `${url}/3/cancelar`);
    expect(solicitud.request.method).toBe('PATCH');
    expect(solicitud.request.params.get('motivo')).toBe('Cambio de planes');
    solicitud.flush({ success: true, data: true, error: '', estadoHttp: 200 });
  });
});
