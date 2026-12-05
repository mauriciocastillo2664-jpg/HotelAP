import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../environments/environment';
import { IRespuesta } from '../modelo/autenticacion';
import { IRestablecerContrasena, ISolicitarRecuperacion } from '../modelo/contrasena';
import { extraerDatos } from './respuesta-api';

@Injectable({ providedIn: 'root' })
export class ContrasenaService {
  private readonly http = inject(HttpClient);

  solicitarRecuperacion(datos: ISolicitarRecuperacion): Observable<boolean> {
    return this.http.post<IRespuesta<boolean>>(`${environment.apiUrl}/Contrasena/SolicitarRecuperacion`, datos).pipe(
      map(respuesta => extraerDatos(respuesta))
    );
  }

  restablecer(datos: IRestablecerContrasena): Observable<boolean> {
    return this.http.post<IRespuesta<boolean>>(`${environment.apiUrl}/Contrasena/Restablecer`, datos).pipe(
      map(respuesta => extraerDatos(respuesta))
    );
  }
}
