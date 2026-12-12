import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../environments/environment';
import { IRespuesta } from '../models/autenticacion';
import { IRegistroCliente, ITipoIdentificacionRegistro } from '../models/registro-cliente';
import { extraerDatos } from './respuesta-api';

@Injectable({ providedIn: 'root' })
export class RegistroClienteService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/RegistroCliente`;

  tiposIdentificacion(): Observable<ITipoIdentificacionRegistro[]> {
    return this.http.get<IRespuesta<ITipoIdentificacionRegistro[]>>(`${this.url}/TiposIdentificacion`).pipe(
      map(respuesta => extraerDatos(respuesta))
    );
  }

  registrar(datos: IRegistroCliente): Observable<boolean> {
    return this.http.post<IRespuesta<boolean>>(this.url, datos).pipe(
      map(respuesta => extraerDatos(respuesta))
    );
  }

  reenviar(email: string): Observable<boolean> {
    return this.http.post<IRespuesta<boolean>>(`${this.url}/Reenviar`, { email }).pipe(
      map(respuesta => extraerDatos(respuesta))
    );
  }
}
