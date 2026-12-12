import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../environments/environment';
import { IRespuesta } from '../models/autenticacion';
import { IConsultaCatalogo, IDetalleHabitacionCatalogo, IFiltrosCatalogo, IPaginaCatalogo } from '../models/catalogo-habitaciones';
import { IConsultaDisponibilidad, IHabitacionDisponible } from '../models/reservacion';
import { extraerDatos } from './respuesta-api';

@Injectable({ providedIn: 'root' })
export class CatalogoHabitacionesService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/CatalogoHabitaciones`;

  filtros(): Observable<IFiltrosCatalogo> {
    return this.http.get<IRespuesta<IFiltrosCatalogo>>(`${this.url}/filtros`).pipe(map(respuesta => extraerDatos(respuesta)));
  }

  buscar(consulta: IConsultaCatalogo, pagina = 1, tamanoPagina = 6): Observable<IPaginaCatalogo> {
    let params = new HttpParams()
      .set('fechaInicio', consulta.fechaInicio)
      .set('fechaFin', consulta.fechaFin)
      .set('cantidadAdultos', consulta.cantidadAdultos)
      .set('cantidadNinos', consulta.cantidadNinos)
      .set('orden', consulta.orden)
      .set('pagina', pagina)
      .set('tamanoPagina', tamanoPagina);
    if (consulta.tipoHabitacionId !== null) {
      params = params.set('tipoHabitacionId', consulta.tipoHabitacionId);
    }
    if (consulta.habitacionId) {
      params = params.set('habitacionId', consulta.habitacionId);
    }
    if (consulta.precioMinimo !== null) {
      params = params.set('precioMinimo', consulta.precioMinimo);
    }
    if (consulta.precioMaximo !== null) {
      params = params.set('precioMaximo', consulta.precioMaximo);
    }
    for (const id of consulta.amenidadIds) {
      params = params.append('amenidadIds', id);
    }
    return this.http.get<IRespuesta<IPaginaCatalogo>>(this.url, { params }).pipe(map(respuesta => extraerDatos(respuesta)));
  }

  detalle(id: number): Observable<IDetalleHabitacionCatalogo> {
    return this.http.get<IRespuesta<IDetalleHabitacionCatalogo>>(`${this.url}/${id}`).pipe(map(respuesta => extraerDatos(respuesta)));
  }

  disponibilidadSeleccionada(id: number, consulta: IConsultaDisponibilidad): Observable<IHabitacionDisponible | null> {
    return this.buscar({
      ...consulta, habitacionId: id, precioMinimo: null, precioMaximo: null, amenidadIds: [], orden: 'tarifa-asc'
    }, 1, 1).pipe(map(resultado => {
      const habitacion = resultado.habitaciones[0];
      return habitacion ? {
        id: habitacion.id, numero: habitacion.numero, piso: habitacion.piso, tipo: habitacion.tipo,
        precioBasePorNoche: habitacion.precioBasePorNoche, noches: habitacion.noches,
        costoSinImpuestos: habitacion.costoSinImpuestos, fotoPrincipal: habitacion.fotoPrincipal,
        amenidades: habitacion.amenidades.map(amenidad => amenidad.nombre).join(', ')
      } : null;
    }));
  }
}
