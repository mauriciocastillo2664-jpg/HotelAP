import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map } from 'rxjs';
import { environment } from '../../environments/environment';
import { IRespuesta } from '../modelo/autenticacion';
import {
  IConsultaReportePeriodo,
  IDashboardHotel,
  IFiltrosReportePeriodo,
  IReportePeriodo,
} from '../modelo/reportes-periodo';
import { extraerDatos } from './respuesta-api';

@Injectable({ providedIn: 'root' })
export class ReportesPeriodoService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/ReportesPeriodo`;

  consultar(consulta: IConsultaReportePeriodo) {
    return this.http
      .get<IRespuesta<IReportePeriodo>>(this.url, {
        params: this.parametros(consulta),
      })
      .pipe(map(extraerDatos));
  }

  exportar(consulta: IConsultaReportePeriodo) {
    return this.http.get(`${this.url}/excel`, {
      params: this.parametros(consulta),
      responseType: 'blob',
    });
  }

  filtros(busqueda: string) {
    return this.http
      .get<IRespuesta<IFiltrosReportePeriodo>>(`${this.url}/filtros`, {
        params: { busqueda },
      })
      .pipe(map(extraerDatos));
  }

  dashboard() {
    return this.http
      .get<IRespuesta<IDashboardHotel>>(`${this.url}/dashboard`)
      .pipe(map(extraerDatos));
  }

  private parametros(consulta: IConsultaReportePeriodo): HttpParams {
    let parametros = new HttpParams();
    for (const [clave, valor] of Object.entries(consulta)) {
      if (valor !== undefined && valor !== null) {
        parametros = parametros.set(clave, String(valor));
      }
    }
    return parametros;
  }
}
