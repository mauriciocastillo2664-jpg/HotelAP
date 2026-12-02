import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../environments/environment';
import { IRespuesta } from '../modelo/autenticacion';
import { IAceptarInvitacion } from '../modelo/invitacion';
import { extraerDatos } from './respuesta-api';

@Injectable({ providedIn: 'root' })
export class InvitacionService {
  private readonly http = inject(HttpClient);

  aceptar(datos: IAceptarInvitacion): Observable<boolean> {
    return this.http.post<IRespuesta<boolean>>(`${environment.apiUrl}/Invitacion/Aceptar`, datos).pipe(
      map(respuesta => extraerDatos(respuesta))
    );
  }

  reenviar(usuarioId: number): Observable<boolean> {
    return this.http.post<IRespuesta<boolean>>(`${environment.apiUrl}/Invitacion/Reenviar/${usuarioId}`, {}).pipe(
      map(respuesta => extraerDatos(respuesta))
    );
  }
}
