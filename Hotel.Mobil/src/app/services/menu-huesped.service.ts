import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../environments/environment';
import { IRespuesta } from '../models/autenticacion';
import { extraerDatos } from './respuesta-api';

export interface IPlatilloMenu {
  id: number;
  categoria: string;
  nombre: string;
  descripcion: string | null;
  precio: number;
  tiempoPreparacion: number;
  imagenUrl?: string | null;
}

@Injectable({ providedIn: 'root' })
export class MenuHuespedService {
  private readonly http = inject(HttpClient);

  listar(pagina: number): Observable<IPlatilloMenu[]> {
    return this.http.get<IRespuesta<IPlatilloMenu[]>>(`${environment.apiUrl}/MenuHuesped`, {
      params: { pagina, tamanoPagina: 20 }
    }).pipe(map(respuesta => extraerDatos(respuesta)));
  }
}
