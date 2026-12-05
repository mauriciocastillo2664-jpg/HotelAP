import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { EMPTY, Observable, expand, map, reduce } from 'rxjs';
import { environment } from '../../environments/environment';
import { IRespuesta } from '../modelo/autenticacion';
import { FilaReporte, IAuditoria, IDescuento, IParametro, ITemporada } from '../modelo/administracion';
import { extraerDatos } from './respuesta-api';

/** La API acepta hasta 100 registros por página. */
const TAMANO_PAGINA = 100;
/** Tope de seguridad: 50 páginas son 5000 registros. */
const MAXIMO_PAGINAS = 50;

/** Parámetros, temporadas, descuentos, reportes y auditoría. */
@Injectable({ providedIn: 'root' })
export class AdministracionService {
  private readonly http = inject(HttpClient);
  private readonly api = environment.apiUrl;

  // ---- Parámetros ----

  listarParametros(): Observable<IParametro[]> {
    return this.todasLasPaginas(pagina => this.http.get<IRespuesta<IParametro[]>>(`${this.api}/Parametro/Listar`, {
      params: { pagina, tamanoPagina: TAMANO_PAGINA }
    }));
  }

  modificarParametro(parametro: IParametro): Observable<IParametro> {
    return this.http.put<IRespuesta<IParametro>>(`${this.api}/Parametro/Modificar`, parametro)
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  // ---- Temporadas ----

  listarTemporadas(): Observable<ITemporada[]> {
    return this.todasLasPaginas(pagina => this.http.get<IRespuesta<ITemporada[]>>(`${this.api}/Temporada/Listar`, {
      params: { pagina, tamanoPagina: TAMANO_PAGINA }
    }));
  }

  crearTemporada(temporada: ITemporada): Observable<ITemporada> {
    return this.http.post<IRespuesta<ITemporada>>(`${this.api}/Temporada/Insertar`, temporada)
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  modificarTemporada(temporada: ITemporada): Observable<ITemporada> {
    return this.http.put<IRespuesta<ITemporada>>(`${this.api}/Temporada/Modificar`, temporada)
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  /** El backend no borra la temporada: la deja inactiva. */
  desactivarTemporada(id: number): Observable<boolean> {
    return this.http.delete<IRespuesta<boolean>>(`${this.api}/Temporada/Eliminar/${id}`)
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  // ---- Descuentos ----

  listarDescuentos(): Observable<IDescuento[]> {
    return this.todasLasPaginas(pagina => this.http.get<IRespuesta<IDescuento[]>>(`${this.api}/Descuento/Listar`, {
      params: { pagina, tamanoPagina: TAMANO_PAGINA }
    }));
  }

  crearDescuento(descuento: IDescuento): Observable<IDescuento> {
    return this.http.post<IRespuesta<IDescuento>>(`${this.api}/Descuento/Insertar`, descuento)
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  modificarDescuento(descuento: IDescuento): Observable<IDescuento> {
    return this.http.put<IRespuesta<IDescuento>>(`${this.api}/Descuento/Modificar`, descuento)
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  /** El backend no borra el descuento: lo deja inactivo. */
  desactivarDescuento(id: number): Observable<boolean> {
    return this.http.delete<IRespuesta<boolean>>(`${this.api}/Descuento/Eliminar/${id}`)
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  // ---- Reportes y auditoría ----

  /** Todas las filas de un reporte de /api/Reportes. */
  consultarReporte(ruta: string): Observable<FilaReporte[]> {
    return this.todasLasPaginas(pagina => this.http.get<IRespuesta<FilaReporte[]>>(`${this.api}/Reportes/${ruta}`, {
      params: { pagina, tamanoPagina: TAMANO_PAGINA }
    }));
  }

  /** Todos los registros de auditoría (la API los devuelve del más antiguo al más reciente). */
  listarAuditoria(): Observable<IAuditoria[]> {
    return this.todasLasPaginas(pagina => this.http.get<IRespuesta<IAuditoria[]>>(`${this.api}/Auditoria`, {
      params: { pagina, tamanoPagina: TAMANO_PAGINA }
    }));
  }

  /** Recorre las páginas hasta recibir una incompleta o llegar al tope. */
  private todasLasPaginas<T>(consulta: (pagina: number) => Observable<IRespuesta<T[]>>): Observable<T[]> {
    const pedir = (pagina: number) => consulta(pagina).pipe(map(respuesta => ({ pagina, datos: extraerDatos(respuesta) })));
    return pedir(1).pipe(
      expand(resultado => resultado.datos.length === TAMANO_PAGINA && resultado.pagina < MAXIMO_PAGINAS
        ? pedir(resultado.pagina + 1) : EMPTY),
      reduce((todos, resultado) => todos.concat(resultado.datos), [] as T[])
    );
  }
}
