import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../environments/environment';
import { IRespuesta } from '../modelo/autenticacion';
import { IActualizarPerfil, ICambiarContrasena, IPerfil } from '../modelo/perfil';
import { extraerDatos } from './respuesta-api';

@Injectable({ providedIn: 'root' })
export class PerfilService {
  private readonly http = inject(HttpClient);

  obtener(): Observable<IPerfil> {
    return this.http.get<IRespuesta<IPerfil>>(`${environment.apiUrl}/Perfil`).pipe(
      map(respuesta => extraerDatos(respuesta))
    );
  }

  actualizar(datos: IActualizarPerfil): Observable<IPerfil> {
    return this.http.put<IRespuesta<IPerfil>>(`${environment.apiUrl}/Perfil`, datos).pipe(
      map(respuesta => extraerDatos(respuesta))
    );
  }

  cambiarContrasena(datos: ICambiarContrasena): Observable<boolean> {
    return this.http.post<IRespuesta<boolean>>(`${environment.apiUrl}/Contrasena/Cambiar`, datos).pipe(
      map(respuesta => extraerDatos(respuesta))
    );
  }
}
