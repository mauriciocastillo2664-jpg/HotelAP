import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../environments/environment';
import { IRespuesta } from '../modelo/autenticacion';
import { IEstadia } from '../modelo/estadia';
import { extraerDatos } from './respuesta-api';

@Injectable({ providedIn: 'root' })
export class EstadiaService {
  private readonly http = inject(HttpClient);
  private readonly api = environment.apiUrl;

  listar(reservacionId: number): Observable<IEstadia[]> {
    return this.http.get<IRespuesta<IEstadia[]>>(`${this.api}/Estadia/${reservacionId}`)
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  registrarEntrada(reservacionId: number, autorizarAnticipado = false, identidadVerificada = false, versionHuespedes = ''): Observable<boolean> {
    return this.http.post<IRespuesta<boolean>>(`${this.api}/Estadia/${reservacionId}/check-in`, null, {
      params: { autorizarAnticipado, identidadVerificada, versionHuespedes }
    }).pipe(map(respuesta => extraerDatos(respuesta)));
  }

  registrarSalida(reservacionId: number): Observable<boolean> {
    return this.http.post<IRespuesta<boolean>>(`${this.api}/Estadia/${reservacionId}/check-out`, null)
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }
}
