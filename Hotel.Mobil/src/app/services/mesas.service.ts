import { HttpClient } from "@angular/common/http";
import { Injectable, inject } from "@angular/core";
import { map } from "rxjs";
import { environment } from "../../environments/environment";
import { IRespuesta } from "../models/autenticacion";
import {
  IMesaDisponible,
  IReservaMesa,
  ISolicitudMesa,
} from "../models/operaciones-hotel";
import { extraerDatos } from "./respuesta-api";
@Injectable({ providedIn: "root" })
export class MesasService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/Mesas`;
  activas() {
    return this.http
      .get<IRespuesta<IMesaDisponible[]>>(`${this.url}/activas`)
      .pipe(map(extraerDatos));
  }
  disponibles(inicio: string, minutos: number, personas: number) {
    return this.http
      .get<
        IRespuesta<IMesaDisponible[]>
      >(`${this.url}/disponibles`, { params: { inicio, minutos, personas } })
      .pipe(map(extraerDatos));
  }
  reservar(datos: ISolicitudMesa) {
    return this.http
      .post<IRespuesta<number>>(this.url, datos)
      .pipe(map(extraerDatos));
  }
  listar(fecha: string, pagina: number) {
    return this.http
      .get<IRespuesta<IReservaMesa[]>>(this.url, { params: { fecha, pagina } })
      .pipe(map(extraerDatos));
  }
  cambiar(reserva: IReservaMesa, estado: string, motivo: string) {
    return this.http
      .patch<
        IRespuesta<boolean>
      >(this.url, { id: reserva.id, version: reserva.version, estado, motivo })
      .pipe(map(extraerDatos));
  }
}
