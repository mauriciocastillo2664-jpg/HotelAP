import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../environments/environment';
import { IRespuesta } from '../modelo/autenticacion';
import { ICliente, IDatosCliente } from '../modelo/cliente';
import { extraerDatos } from './respuesta-api';

@Injectable({ providedIn: 'root' })
export class ClienteService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/Cliente`;

  listar(pagina = 1, tamanoPagina = 20): Observable<ICliente[]> {
    return this.http.get<IRespuesta<ICliente[]>>(`${this.url}/Listar`, {
      params: { pagina, tamanoPagina }
    }).pipe(map(respuesta => extraerDatos(respuesta)));
  }

  buscar(texto: string, pagina = 1, tamanoPagina = 20): Observable<ICliente[]> {
    return this.http.get<IRespuesta<ICliente[]>>(`${this.url}/Buscar`, {
      params: { texto, pagina, tamanoPagina }
    }).pipe(map(respuesta => extraerDatos(respuesta)));
  }

  obtener(id: number): Observable<ICliente> {
    return this.http.get<IRespuesta<ICliente>>(`${this.url}/Obtener/${id}`)
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  insertar(datos: IDatosCliente): Observable<ICliente> {
    return this.http.post<IRespuesta<ICliente>>(`${this.url}/Insertar`, datos)
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  modificar(datos: IDatosCliente): Observable<ICliente> {
    return this.http.put<IRespuesta<ICliente>>(`${this.url}/Modificar`, datos)
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }
}
