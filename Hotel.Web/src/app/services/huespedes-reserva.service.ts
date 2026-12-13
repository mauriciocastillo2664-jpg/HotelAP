import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../environments/environment';
import { IRespuesta } from '../modelo/autenticacion';
import { IAcompanante, IRegistroHuespedes } from '../modelo/registro-huespedes';
import { extraerDatos } from './respuesta-api';

@Injectable({ providedIn: 'root' })
export class HuespedesReservaService {
  private readonly http = inject(HttpClient);
  private readonly api = environment.apiUrl;

  obtener(id: number): Observable<IRegistroHuespedes> {
    return this.http
      .get<
        IRespuesta<IRegistroHuespedes>
      >(`${this.api}/HuespedReservacion/reservacion/${id}/registro`)
      .pipe(map(extraerDatos));
  }

  tipos(): Observable<{ id: number; nombre: string }[]> {
    return this.http
      .get<
        IRespuesta<{ id: number; nombre: string }[]>
      >(`${this.api}/RegistroCliente/TiposIdentificacion`)
      .pipe(map(extraerDatos));
  }

  guardar(
    id: number,
    rowVersion: string,
    acompanantes: IAcompanante[]
  ): Observable<IRegistroHuespedes> {
    return this.http
      .put<
        IRespuesta<IRegistroHuespedes>
      >(`${this.api}/HuespedReservacion/reservacion/${id}/acompanantes`, { rowVersion, acompanantes })
      .pipe(map(extraerDatos));
  }
}
