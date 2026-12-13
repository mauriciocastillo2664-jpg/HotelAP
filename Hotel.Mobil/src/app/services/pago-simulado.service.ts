import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../environments/environment';
import { IRespuesta } from '../models/autenticacion';
import {
  IComprobantePagoSimulado,
  IPagoSimulado,
  TipoPagoAplicacion
} from '../models/pago-simulado';
import { AutenticacionService } from './autenticacion.service';
import { extraerDatos } from './respuesta-api';

@Injectable({ providedIn: 'root' })
export class PagoSimuladoService {
  private readonly http = inject(HttpClient);
  private readonly autenticacion = inject(AutenticacionService);
  private readonly url = `${environment.apiUrl}/PagoSimulado`;
  private readonly solicitudes = new Map<string, IPagoSimulado>();

  configuracion(): Observable<{ habilitado: boolean }> {
    return this.http.get<{ habilitado: boolean }>(`${this.url}/configuracion`);
  }

  pendiente(reservacionId: number, pedidoId: number): IPagoSimulado | null {
    return this.solicitudes.get(this.clave(reservacionId, pedidoId)) ?? null;
  }

  preparar(
    reservacionId: number,
    pedidoId: number,
    tipo: TipoPagoAplicacion,
    montoEsperado: number
  ): IPagoSimulado {
    const pendiente = this.pendiente(reservacionId, pedidoId);
    if (pendiente) {
      return pendiente;
    }
    const solicitud: IPagoSimulado = {
      tipo,
      montoEsperado,
      solicitudId: crypto.randomUUID(),
      ...(pedidoId ? { pedidoId } : { reservacionId })
    };
    this.solicitudes.set(this.clave(reservacionId, pedidoId), solicitud);
    return solicitud;
  }

  confirmar(solicitud: IPagoSimulado): Observable<IComprobantePagoSimulado> {
    // Los datos de la tarjeta no forman parte del contrato HTTP.
    const { tipo, ...datos } = solicitud;
    return this.http
      .post<IRespuesta<IComprobantePagoSimulado>>(`${this.url}/${tipo}`, datos)
      .pipe(map(extraerDatos));
  }

  finalizar(solicitud: IPagoSimulado): void {
    this.solicitudes.delete(
      this.clave(solicitud.reservacionId ?? 0, solicitud.pedidoId ?? 0)
    );
  }

  private clave(reservacionId: number, pedidoId: number): string {
    return `${this.autenticacion.usuario()?.id}:${pedidoId ? 'pedido' : 'reserva'}:${pedidoId || reservacionId}`;
  }
}
