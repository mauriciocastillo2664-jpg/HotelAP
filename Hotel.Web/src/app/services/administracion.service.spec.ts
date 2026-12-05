import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../environments/environment';
import { FilaReporte, IAuditoria, IDescuento, IParametro } from '../modelo/administracion';
import { AdministracionService } from './administracion.service';

describe('AdministracionService', () => {
  let servicio: AdministracionService;
  let http: HttpTestingController;
  const api = environment.apiUrl;
  const ok = (data: unknown) => ({ success: true, data, error: '', estadoHttp: 200 });

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    servicio = TestBed.inject(AdministracionService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('listarAuditoria recorre las páginas hasta una incompleta', () => {
    let registros: IAuditoria[] = [];
    servicio.listarAuditoria().subscribe(datos => registros = datos);
    http.expectOne(`${api}/Auditoria?pagina=1&tamanoPagina=100`).flush(ok(Array.from({ length: 100 }, (_, i) => ({ id: i + 1 }))));
    http.expectOne(`${api}/Auditoria?pagina=2&tamanoPagina=100`).flush(ok([{ id: 101 }]));
    expect(registros.length).toBe(101);
  });

  it('consultarReporte usa la ruta del reporte', () => {
    let filas: FilaReporte[] = [];
    servicio.consultarReporte('ocupacion-actual').subscribe(datos => filas = datos);
    http.expectOne(`${api}/Reportes/ocupacion-actual?pagina=1&tamanoPagina=100`).flush(ok([{ estado: 'Disponible', cantidad: 8 }]));
    expect(filas).toEqual([{ estado: 'Disponible', cantidad: 8 }]);
  });

  it('modifica un parámetro con PUT', () => {
    const parametro: IParametro = { id: 2, clave: 'IVA', valor: '13', tipoDato: 'Decimal', descripcion: null, fechaModificacion: '' };
    servicio.modificarParametro(parametro).subscribe();
    const solicitud = http.expectOne(`${api}/Parametro/Modificar`);
    expect(solicitud.request.method).toBe('PUT');
    expect(solicitud.request.body).toEqual(parametro);
    solicitud.flush(ok(parametro));
  });

  it('crea y desactiva descuentos y temporadas', () => {
    const descuento = { id: 0, nombre: 'Verano', codigo: 'VERANO' } as IDescuento;
    servicio.crearDescuento(descuento).subscribe();
    const crear = http.expectOne(`${api}/Descuento/Insertar`);
    expect(crear.request.method).toBe('POST');
    crear.flush(ok({ ...descuento, id: 5 }));

    servicio.desactivarDescuento(5).subscribe();
    const desactivar = http.expectOne(`${api}/Descuento/Eliminar/5`);
    expect(desactivar.request.method).toBe('DELETE');
    desactivar.flush(ok(true));

    servicio.desactivarTemporada(3).subscribe();
    const temporada = http.expectOne(`${api}/Temporada/Eliminar/3`);
    expect(temporada.request.method).toBe('DELETE');
    temporada.flush(ok(true));
  });

  it('convierte en error una respuesta sin éxito', () => {
    let estado = 0;
    servicio.listarDescuentos().subscribe({ error: error => estado = error.status });
    http.expectOne(`${api}/Descuento/Listar?pagina=1&tamanoPagina=100`)
      .flush({ success: false, data: null, error: 'No tenés permiso.', estadoHttp: 403 });
    expect(estado).toBe(403);
  });
});
