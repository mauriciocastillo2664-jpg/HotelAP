import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../environments/environment';
import { IRespuesta } from '../models/autenticacion';
import { IComprobantePagoSimulado, IPagoSimulado } from '../models/pago-simulado';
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

  preparar(reservacionId: number, montoEsperado: number): IPagoSimulado {
    const clave = this.clave(reservacionId);
    const pendiente = this.solicitudes.get(clave);
    if (pendiente) {
      return pendiente;
    }
    const solicitud: IPagoSimulado = {
      reservacionId,
      montoEsperado,
      solicitudId: crypto.randomUUID()
    };
    this.solicitudes.set(clave, solicitud);
    return solicitud;
  }

  confirmar(solicitud: IPagoSimulado): Observable<IComprobantePagoSimulado> {
    return this.http.post<IRespuesta<IComprobantePagoSimulado>>(`${this.url}/anticipo`, solicitud)
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  finalizar(reservacionId: number): void {
    this.solicitudes.delete(this.clave(reservacionId));
  }

  private clave(reservacionId: number): string {
    return `${this.autenticacion.usuario()?.id}:${reservacionId}`;
  }
}
