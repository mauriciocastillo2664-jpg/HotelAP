import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map, of, switchMap } from 'rxjs';
import { environment } from '../../environments/environment';
import { IRespuesta } from '../modelo/autenticacion';
import { ICrearUsuario, IEstadoUsuario, IModificarUsuario, ITipoIdentificacion, IUsuario } from '../modelo/usuario';
import { extraerDatos } from './respuesta-api';

@Injectable({ providedIn: 'root' })
export class UsuarioService {
  private readonly http = inject(HttpClient);

  listar(pagina = 1, tamanoPagina = 20): Observable<IUsuario[]> {
    return this.http.get<IRespuesta<IUsuario[]>>(`${environment.apiUrl}/Usuario`, {
      params: { pagina, tamanoPagina }
    }).pipe(map(respuesta => extraerDatos(respuesta)));
  }

  obtener(id: number): Observable<IUsuario> {
    return this.http.get<IRespuesta<IUsuario>>(`${environment.apiUrl}/Usuario/${id}`)
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  insertar(datos: ICrearUsuario): Observable<IUsuario> {
    return this.http.post<IRespuesta<IUsuario>>(`${environment.apiUrl}/Usuario`, datos)
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  modificar(id: number, datos: IModificarUsuario): Observable<IUsuario> {
    return this.http.put<IRespuesta<IUsuario>>(`${environment.apiUrl}/Usuario/${id}`, datos)
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  cambiarEstado(usuarioId: number, estadoId: number): Observable<boolean> {
    return this.http.patch<IRespuesta<boolean>>(
      `${environment.apiUrl}/Usuario/${usuarioId}/estado/${estadoId}`, {}
    ).pipe(map(respuesta => extraerDatos(respuesta)));
  }

  asignarRol(usuarioId: number, rolId: number): Observable<boolean> {
    return this.http.post<IRespuesta<boolean>>(
      `${environment.apiUrl}/Usuario/${usuarioId}/roles/${rolId}`, {}
    ).pipe(map(respuesta => extraerDatos(respuesta)));
  }

  quitarRol(usuarioId: number, rolId: number): Observable<boolean> {
    return this.http.delete<IRespuesta<boolean>>(
      `${environment.apiUrl}/Usuario/${usuarioId}/roles/${rolId}`
    ).pipe(map(respuesta => extraerDatos(respuesta)));
  }

  listarTiposIdentificacion(): Observable<ITipoIdentificacion[]> {
    return this.listarCatalogo<ITipoIdentificacion>('TipoIdentificacion/Listar');
  }

  listarEstados(): Observable<IEstadoUsuario[]> {
    return this.listarCatalogo<IEstadoUsuario>('EstadoUsuario/Listar');
  }

  private listarCatalogo<T>(ruta: string, pagina = 1): Observable<T[]> {
    const tamanoPagina = 100;
    return this.http.get<IRespuesta<T[]>>(`${environment.apiUrl}/${ruta}`, {
      params: { pagina, tamanoPagina }
    }).pipe(
      map(respuesta => extraerDatos(respuesta)),
      switchMap(datos => {
        if (datos.length < tamanoPagina) {
          return of(datos);
        }
        return this.listarCatalogo<T>(ruta, pagina + 1).pipe(
          map(siguientes => [...datos, ...siguientes])
        );
      })
    );
  }
}

