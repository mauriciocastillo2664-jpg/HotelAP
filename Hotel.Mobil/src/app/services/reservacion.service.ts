import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { EMPTY, Observable, expand, map, reduce } from 'rxjs';
import { environment } from '../../environments/environment';
import { IRespuesta } from '../models/autenticacion';
import {
  ICotizacionReserva, ICrearReservacion, IConsultaDisponibilidad, IEstadoReservacion, IHabitacionDisponible, IHistorialReservacion,
  IHuespedReservacion, IModificarReservacion, IReservacion, IReservacionHabitacion
} from '../models/reservacion';
import { extraerDatos } from './respuesta-api';

@Injectable({ providedIn: 'root' })
export class ReservacionService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/Reservacion`;

  cotizar(datos: ICrearReservacion): Observable<ICotizacionReserva> {
    return this.http.post<IRespuesta<ICotizacionReserva>>(`${this.url}/cotizar`, datos)
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  tarifasTodoIncluido(): Observable<{ adulto: number; nino: number }> {
    return this.http.get<IRespuesta<{ todoIncluidoAdultoPorNoche: number; todoIncluidoNinoPorNoche: number }>>(
      `${environment.apiUrl}/CatalogoHabitaciones/filtros`
    ).pipe(
      map(extraerDatos),
      map(datos => ({ adulto: datos.todoIncluidoAdultoPorNoche, nino: datos.todoIncluidoNinoPorNoche }))
    );
  }

  listar(pagina = 1, tamanoPagina = 20): Observable<IReservacion[]> {
    return this.http.get<IRespuesta<IReservacion[]>>(this.url, {
      params: { pagina, tamanoPagina }
    }).pipe(map(respuesta => extraerDatos(respuesta)));
  }

  /**
   * Todas las reservaciones, recorriendo las páginas de 100 en 100. La API no filtra por fecha ni por
   * estado, así que las pantallas de entrada y salida filtran en el navegador.
   */
  listarTodas(): Observable<IReservacion[]> {
    const tamano = 100;
    return this.listar(1, tamano).pipe(
      expand((pagina, indice) => pagina.length === tamano && indice < 49 ? this.listar(indice + 2, tamano) : EMPTY),
      reduce((todas, pagina) => todas.concat(pagina), [] as IReservacion[])
    );
  }

  obtener(id: number): Observable<IReservacion> {
    return this.http.get<IRespuesta<IReservacion>>(`${this.url}/${id}`)
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  crear(datos: ICrearReservacion): Observable<IReservacion> {
    return this.http.post<IRespuesta<IReservacion>>(this.url, datos)
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  modificar(datos: IModificarReservacion): Observable<boolean> {
    return this.http.put<IRespuesta<boolean>>(this.url, datos)
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  cancelar(id: number, motivo: string): Observable<boolean> {
    return this.http.patch<IRespuesta<boolean>>(`${this.url}/${id}/cancelar`, null, {
      params: { motivo }
    }).pipe(map(respuesta => extraerDatos(respuesta)));
  }

  /** Habitaciones libres para las fechas y la cantidad de huéspedes, de la más económica a la más cara. */
  buscarDisponibilidad(consulta: IConsultaDisponibilidad, pagina = 1, tamanoPagina = 100): Observable<IHabitacionDisponible[]> {
    let params = new HttpParams()
      .set('fechaInicio', consulta.fechaInicio)
      .set('fechaFin', consulta.fechaFin)
      .set('cantidadAdultos', consulta.cantidadAdultos)
      .set('cantidadNinos', consulta.cantidadNinos)
      .set('pagina', pagina)
      .set('tamanoPagina', tamanoPagina);
    if (consulta.tipoHabitacionId) {
      params = params.set('tipoHabitacionId', consulta.tipoHabitacionId);
    }
    return this.http.get<IRespuesta<IHabitacionDisponible[]>>(`${this.url}/disponibilidad`, { params })
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  listarHabitaciones(reservacionId: number): Observable<IReservacionHabitacion[]> {
    return this.http.get<IRespuesta<IReservacionHabitacion[]>>(
      `${environment.apiUrl}/ReservacionHabitacion/reservacion/${reservacionId}`
    ).pipe(map(respuesta => extraerDatos(respuesta)));
  }

  listarHuespedes(reservacionId: number): Observable<IHuespedReservacion[]> {
    return this.http.get<IRespuesta<IHuespedReservacion[]>>(
      `${environment.apiUrl}/HuespedReservacion/reservacion/${reservacionId}`
    ).pipe(map(respuesta => extraerDatos(respuesta)));
  }

  listarHistorial(reservacionId: number): Observable<IHistorialReservacion[]> {
    return this.http.get<IRespuesta<IHistorialReservacion[]>>(
      `${environment.apiUrl}/HistorialReservacion/reservacion/${reservacionId}`,
      { params: { pagina: 1, tamanoPagina: 100 } }
    ).pipe(map(respuesta => extraerDatos(respuesta)));
  }

  listarEstados(): Observable<IEstadoReservacion[]> {
    return this.http.get<IRespuesta<IEstadoReservacion[]>>(`${environment.apiUrl}/EstadoReservacion/Listar`, {
      params: { pagina: 1, tamanoPagina: 100 }
    }).pipe(map(respuesta => extraerDatos(respuesta).sort((a, b) => a.id - b.id)));
  }
}
