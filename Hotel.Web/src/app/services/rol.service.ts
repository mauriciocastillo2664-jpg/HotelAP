import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { EMPTY, Observable, expand, map, reduce } from 'rxjs';
import { environment } from '../../environments/environment';
import { IRespuesta } from '../modelo/autenticacion';
import { IPermiso, IRol } from '../modelo/rol';
import { extraerDatos } from './respuesta-api';

@Injectable({ providedIn: 'root' })
export class RolService {
  private readonly http = inject(HttpClient);

  listarRoles(pagina = 1, tamanoPagina = 100): Observable<IRol[]> {
    return this.http.get<IRespuesta<IRol[]>>(`${environment.apiUrl}/Rol`, {
      params: { pagina, tamanoPagina }
    }).pipe(map(respuesta => extraerDatos(respuesta)));
  }

  listarTodosRoles(): Observable<IRol[]> {
    return this.listarCatalogoCompleto(pagina => this.listarRoles(pagina));
  }

  obtenerRol(id: number): Observable<IRol> {
    return this.http.get<IRespuesta<IRol>>(`${environment.apiUrl}/Rol/${id}`)
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  listarPermisos(pagina = 1, tamanoPagina = 100): Observable<IPermiso[]> {
    return this.http.get<IRespuesta<IPermiso[]>>(`${environment.apiUrl}/Permiso`, {
      params: { pagina, tamanoPagina }
    }).pipe(map(respuesta => extraerDatos(respuesta)));
  }

  listarTodosPermisos(): Observable<IPermiso[]> {
    return this.listarCatalogoCompleto(pagina => this.listarPermisos(pagina));
  }

  asignarPermiso(rolId: number, permisoId: number): Observable<boolean> {
    return this.http.post<IRespuesta<boolean>>(
      `${environment.apiUrl}/Rol/${rolId}/permisos/${permisoId}`,
      {}
    ).pipe(map(respuesta => extraerDatos(respuesta)));
  }

  quitarPermiso(rolId: number, permisoId: number): Observable<boolean> {
    return this.http.delete<IRespuesta<boolean>>(
      `${environment.apiUrl}/Rol/${rolId}/permisos/${permisoId}`
    ).pipe(map(respuesta => extraerDatos(respuesta)));
  }

  private listarCatalogoCompleto<T>(consultar: (pagina: number) => Observable<T[]>): Observable<T[]> {
    // La API devuelve listas paginadas. Se recorren todas las páginas antes de mostrarlas.
    const tamanoPagina = 100;
    return consultar(1).pipe(
      expand((registros, indice) => {
        return registros.length === tamanoPagina ? consultar(indice + 2) : EMPTY;
      }),
      reduce((acumulados: T[], registros) => [...acumulados, ...registros], [])
    );
  }
}
