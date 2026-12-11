import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../environments/environment';
import { IPago, montoValido, saldoPago } from '../modelo/finanzas';
import { FinanzasService } from './finanzas.service';

describe('FinanzasService', () => {
  let servicio: FinanzasService;
  let http: HttpTestingController;
  const api = environment.apiUrl;
  const ok = (data: unknown) => ({ success: true, data, error: '', estadoHttp: 200 });

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    servicio = TestBed.inject(FinanzasService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('obtenerPagoReservacion busca el pago de la reservación entre los del cliente', () => {
    let resultado: IPago | null | undefined;
    servicio.obtenerPagoReservacion(8, 2).subscribe(pago => resultado = pago);
    const solicitud = http.expectOne(peticion => peticion.url === `${api}/Pago/cliente/8`);
    expect(solicitud.request.params.get('tamanoPagina')).toBe('100');
    solicitud.flush(ok([{ id: 1, reservacionId: 1 }, { id: 2, reservacionId: 2 }]));
    expect(resultado?.id).toBe(2);
  });

  it('obtenerPagoReservacion devuelve null si la reservación no tiene pago', () => {
    let resultado: IPago | null | undefined;
    servicio.obtenerPagoReservacion(8, 9).subscribe(pago => resultado = pago);
    http.expectOne(`${api}/Pago/cliente/8?pagina=1&tamanoPagina=100`).flush(ok([{ id: 1, reservacionId: 1 }]));
    expect(resultado).toBeNull();
  });

  it('registrarAbono envía el cuerpo y reversarAbono usa PATCH', () => {
    const datos = { reservacionId: 3, monto: 5000, metodoPagoId: 2, referencia: 'AUT-1', ultimosDigitos: '4242' };
    servicio.registrarAbono(datos).subscribe();
    const abono = http.expectOne(`${api}/Abono`);
    expect(abono.request.method).toBe('POST');
    expect(abono.request.body).toEqual(datos);
    abono.flush(ok(true));

    servicio.reversarAbono(7, 'Cobro duplicado').subscribe();
    const reverso = http.expectOne(`${api}/Abono/reversar`);
    expect(reverso.request.method).toBe('PATCH');
    expect(reverso.request.body).toEqual({ abonoId: 7, motivo: 'Cobro duplicado' });
    reverso.flush(ok(true));
  });

  it('registrarCargo y registrarAjuste envían los datos como parámetros', () => {
    servicio.registrarCargo(3, 'Lavandería', 4500.5).subscribe();
    const cargo = http.expectOne(peticion => peticion.url === `${api}/CargoAdicional/3`);
    expect(cargo.request.method).toBe('POST');
    expect(cargo.request.params.get('concepto')).toBe('Lavandería');
    expect(cargo.request.params.get('monto')).toBe('4500.5');
    cargo.flush(ok(true));

    servicio.registrarAjuste(3, -2000, 'Compensación').subscribe();
    const ajuste = http.expectOne(peticion => peticion.url === `${api}/AjusteCuenta/3`);
    expect(ajuste.request.params.get('monto')).toBe('-2000');
    expect(ajuste.request.params.get('motivo')).toBe('Compensación');
    ajuste.flush(ok(true));
  });

  it('enviarFactura pide el envío por POST', () => {
    let enviado = false;
    servicio.enviarFactura(5).subscribe(resultado => enviado = resultado);
    const solicitud = http.expectOne(`${api}/Factura/5/Enviar`);
    expect(solicitud.request.method).toBe('POST');
    solicitud.flush(ok(true));
    expect(enviado).toBeTrue();
  });

  it('convierte una respuesta sin éxito en error con el mensaje de la API', () => {
    let error: HttpErrorResponse | undefined;
    servicio.listarCargos(3).subscribe({ error: e => error = e });
    http.expectOne(peticion => peticion.url === `${api}/CargoAdicional/3`)
      .flush({ success: false, data: null, error: 'La operación no cumple las reglas', estadoHttp: 400 });
    expect(error?.status).toBe(400);
    expect(error?.error.error).toBe('La operación no cumple las reglas');
  });

  it('saldoPago usa la columna calculada o total menos abonado', () => {
    const pago = { montoTotal: 116000, totalAbonado: 34800.3, saldo: null } as IPago;
    expect(saldoPago(pago)).toBe(81199.7);
    expect(saldoPago({ ...pago, saldo: 10 })).toBe(10);
  });

  it('montoValido acepta hasta dos decimales', () => {
    expect(montoValido(10.25)).toBeTrue();
    expect(montoValido(10.255)).toBeFalse();
    expect(montoValido(null)).toBeFalse();
  });
});
