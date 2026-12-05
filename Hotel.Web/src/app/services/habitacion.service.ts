import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../environments/environment';
import { IRespuesta } from '../modelo/autenticacion';
import { IAmenidad, IEstadoHabitacion, IHabitacion, IHistorialEstadoHabitacion } from '../modelo/habitacion';
import { extraerDatos } from './respuesta-api';

@Injectable({ providedIn: 'root' })
export class HabitacionService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/Habitacion`;

  buscar(texto: string, pagina = 1, tamanoPagina = 20): Observable<IHabitacion[]> {
    return this.http.get<IRespuesta<IHabitacion[]>>(`${this.url}/Buscar`, {
      params: { texto, pagina, tamanoPagina }
    }).pipe(map(respuesta => extraerDatos(respuesta)));
  }

  obtener(id: number): Observable<IHabitacion> {
    return this.http.get<IRespuesta<IHabitacion>>(`${this.url}/Obtener/${id}`)
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  insertar(datos: IHabitacion): Observable<IHabitacion> {
    return this.http.post<IRespuesta<IHabitacion>>(`${this.url}/Insertar`, datos)
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  modificar(datos: IHabitacion): Observable<IHabitacion> {
    return this.http.put<IRespuesta<IHabitacion>>(`${this.url}/Modificar`, datos)
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  /** El backend no borra la habitación: la deja inactiva. Falla si tiene reservaciones vigentes. */
  desactivar(id: number): Observable<boolean> {
    return this.http.delete<IRespuesta<boolean>>(`${this.url}/Eliminar/${id}`)
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  listarAmenidades(habitacionId: number): Observable<IAmenidad[]> {
    return this.http.get<IRespuesta<IAmenidad[]>>(`${this.url}/${habitacionId}/Amenidades`)
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  asignarAmenidad(habitacionId: number, amenidadId: number): Observable<boolean> {
    return this.http.post<IRespuesta<boolean>>(`${this.url}/${habitacionId}/Amenidades/${amenidadId}`, null)
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  quitarAmenidad(habitacionId: number, amenidadId: number): Observable<boolean> {
    return this.http.delete<IRespuesta<boolean>>(`${this.url}/${habitacionId}/Amenidades/${amenidadId}`)
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  cambiarEstado(habitacionId: number, estadoId: number, motivo: string): Observable<boolean> {
    return this.http.post<IRespuesta<boolean>>(`${this.url}/${habitacionId}/CambiarEstado`, null, {
      params: { estadoId, motivo }
    }).pipe(map(respuesta => extraerDatos(respuesta)));
  }

  listarHistorial(habitacionId: number, pagina = 1, tamanoPagina = 100): Observable<IHistorialEstadoHabitacion[]> {
    return this.http.get<IRespuesta<IHistorialEstadoHabitacion[]>>(
      `${environment.apiUrl}/HistorialEstadoHabitacion/habitacion/${habitacionId}`,
      { params: { pagina, tamanoPagina } }
    ).pipe(map(respuesta => extraerDatos(respuesta)));
  }

  listarEstados(): Observable<IEstadoHabitacion[]> {
    return this.http.get<IRespuesta<IEstadoHabitacion[]>>(`${environment.apiUrl}/EstadoHabitacion/Listar`, {
      params: { pagina: 1, tamanoPagina: 100 }
    }).pipe(map(respuesta => extraerDatos(respuesta)));
  }

  /** Catálogo completo de amenidades; el backend lo restringe a Habitaciones.Editar. */
  listarCatalogoAmenidades(): Observable<IAmenidad[]> {
    return this.http.get<IRespuesta<IAmenidad[]>>(`${environment.apiUrl}/Amenidad/Listar`, {
      params: { pagina: 1, tamanoPagina: 100 }
    }).pipe(map(respuesta => extraerDatos(respuesta)));
  }
}
