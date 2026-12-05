import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../environments/environment';
import { IRespuesta } from '../modelo/autenticacion';
import { ITipoHabitacion } from '../modelo/tipo-habitacion';
import { extraerDatos } from './respuesta-api';

@Injectable({ providedIn: 'root' })
export class TipoHabitacionService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/TipoHabitacion`;

  listar(pagina = 1, tamanoPagina = 100): Observable<ITipoHabitacion[]> {
    return this.http.get<IRespuesta<ITipoHabitacion[]>>(`${this.url}/Listar`, {
      params: { pagina, tamanoPagina }
    }).pipe(map(respuesta => extraerDatos(respuesta)));
  }

  obtener(id: number): Observable<ITipoHabitacion> {
    return this.http.get<IRespuesta<ITipoHabitacion>>(`${this.url}/Obtener/${id}`)
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  insertar(datos: ITipoHabitacion): Observable<ITipoHabitacion> {
    return this.http.post<IRespuesta<ITipoHabitacion>>(`${this.url}/Insertar`, datos)
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  modificar(datos: ITipoHabitacion): Observable<ITipoHabitacion> {
    return this.http.put<IRespuesta<ITipoHabitacion>>(`${this.url}/Modificar`, datos)
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  /** El backend no borra el tipo: lo deja inactivo. */
  desactivar(id: number): Observable<boolean> {
    return this.http.delete<IRespuesta<boolean>>(`${this.url}/Eliminar/${id}`)
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }
}
