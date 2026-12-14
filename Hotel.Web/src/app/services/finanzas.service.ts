import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { EMPTY, Observable, expand, map, reduce } from 'rxjs';
import { environment } from '../../environments/environment';
import { IRespuesta } from '../modelo/autenticacion';
import {
  IAbono, IAjusteCuenta, ICargoAdicional, IDetalleCuenta, IFactura, IFacturaDetalle, IPago, IRegistrarAbono
} from '../modelo/finanzas';
import { extraerDatos } from './respuesta-api';

@Injectable({ providedIn: 'root' })
export class FinanzasService {
  private readonly http = inject(HttpClient);
  private readonly api = environment.apiUrl;
  private readonly todo = { pagina: 1, tamanoPagina: 100 };

  listarPagosCliente(clienteId: number): Observable<IPago[]> {
    return this.http.get<IRespuesta<IPago[]>>(`${this.api}/Pago/cliente/${clienteId}`, { params: this.todo })
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  // la api lista pagos por cliente, se busca el de la reservación
  obtenerPagoReservacion(clienteId: number, reservacionId: number): Observable<IPago | null> {
    return this.listarPagosCliente(clienteId)
      .pipe(map(pagos => pagos.find(pago => pago.reservacionId === reservacionId) ?? null));
  }

  obtenerDetalleCuenta(reservacionId: number): Observable<IDetalleCuenta> {
    return this.http.get<IRespuesta<IDetalleCuenta>>(`${this.api}/Pago/reservacion/${reservacionId}/detalle`)
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  listarAbonos(pagoId: number): Observable<IAbono[]> {
    return this.http.get<IRespuesta<IAbono[]>>(`${this.api}/Abono/pago/${pagoId}`, { params: this.todo })
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  registrarAbono(datos: IRegistrarAbono): Observable<boolean> {
    return this.http.post<IRespuesta<boolean>>(`${this.api}/Abono`, datos)
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  reversarAbono(abonoId: number, motivo: string): Observable<boolean> {
    return this.http.patch<IRespuesta<boolean>>(`${this.api}/Abono/reversar`, { abonoId, motivo })
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  listarFacturas(): Observable<IFactura[]> {
    const tamano = 100;
    const pagina = (numero: number) => this.http.get<IRespuesta<IFactura[]>>(`${this.api}/Factura`, {
      params: { pagina: numero, tamanoPagina: tamano }
    }).pipe(map(respuesta => extraerDatos(respuesta)));
    return pagina(1).pipe(
      expand((lista, indice) => lista.length === tamano && indice < 49 ? pagina(indice + 2) : EMPTY),
      reduce((todas, lista) => todas.concat(lista), [] as IFactura[])
    );
  }

  listarFacturasCliente(clienteId: number): Observable<IFactura[]> {
    return this.http.get<IRespuesta<IFactura[]>>(`${this.api}/Factura/cliente/${clienteId}`, { params: this.todo })
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  obtenerFactura(id: number): Observable<IFactura> {
    return this.http.get<IRespuesta<IFactura>>(`${this.api}/Factura/${id}`)
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  // la api lo deja en cola y el servicio de correos lo manda al email del cliente
  enviarFactura(id: number): Observable<boolean> {
    return this.http.post<IRespuesta<boolean>>(`${this.api}/Factura/${id}/Enviar`, {})
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  listarDetallesFactura(facturaId: number): Observable<IFacturaDetalle[]> {
    return this.http.get<IRespuesta<IFacturaDetalle[]>>(`${this.api}/FacturaDetalle/factura/${facturaId}`, { params: this.todo })
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  listarCargos(reservacionId: number): Observable<ICargoAdicional[]> {
    return this.http.get<IRespuesta<ICargoAdicional[]>>(`${this.api}/CargoAdicional/${reservacionId}`, { params: this.todo })
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  registrarCargo(reservacionId: number, concepto: string, monto: number): Observable<boolean> {
    return this.http.post<IRespuesta<boolean>>(`${this.api}/CargoAdicional/${reservacionId}`, null, {
      params: { concepto, monto }
    }).pipe(map(respuesta => extraerDatos(respuesta)));
  }

  listarAjustes(reservacionId: number): Observable<IAjusteCuenta[]> {
    return this.http.get<IRespuesta<IAjusteCuenta[]>>(`${this.api}/AjusteCuenta/${reservacionId}`, { params: this.todo })
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  registrarAjuste(reservacionId: number, monto: number, motivo: string): Observable<boolean> {
    return this.http.post<IRespuesta<boolean>>(`${this.api}/AjusteCuenta/${reservacionId}`, null, {
      params: { monto, motivo }
    }).pipe(map(respuesta => extraerDatos(respuesta)));
  }
}
