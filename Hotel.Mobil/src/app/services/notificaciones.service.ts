import { HttpClient } from "@angular/common/http";
import { Injectable, inject, signal } from "@angular/core";
import { firstValueFrom } from "rxjs";
import {
  HubConnection,
  HubConnectionBuilder,
  HttpTransportType,
  LogLevel,
} from "@microsoft/signalr";
import { environment } from "../../environments/environment";
import { IRespuesta } from "../models/autenticacion";
import { ICentroNotificaciones } from "../models/operaciones-hotel";
import { AutenticacionService } from "./autenticacion.service";
import { extraerDatos } from "./respuesta-api";

@Injectable({ providedIn: "root" })
export class NotificacionesService {
  private readonly http = inject(HttpClient);
  private readonly autenticacion = inject(AutenticacionService);
  private conexion: HubConnection | null = null;
  private generacion = 0;
  readonly centro = signal<ICentroNotificaciones>({
    totalNoLeidas: 0,
    elementos: [],
  });
  readonly conectada = signal(false);
  readonly cambio = signal(0);
  readonly error = signal("");
  pagina = 1;

  async iniciar(): Promise<void> {
    await this.detener();
    const version = this.generacion;
    const usuarioId = this.autenticacion.usuario()?.id;
    if (!usuarioId) return;
    this.cargar(1);
    const url = environment.apiUrl.replace(/\/api\/?$/, "/hubs/notificaciones");
    const conexion = new HubConnectionBuilder()
      .withUrl(url, {
        transport: HttpTransportType.LongPolling,
        withCredentials: false,
        accessTokenFactory: () =>
          firstValueFrom(this.autenticacion.obtenerTokenVigente()),
      })
      .withAutomaticReconnect([0, 2000, 5000, 10000, 30000])
      .configureLogging(LogLevel.None)
      .build();
    this.conexion = conexion;
    conexion.on("Cambio", () => {
      this.cambio.update((valor) => valor + 1);
      this.cargar(this.pagina);
    });
    conexion.onreconnecting(() => this.conectada.set(false));
    conexion.onreconnected(() => {
      this.conectada.set(true);
      this.cargar(this.pagina);
    });
    conexion.onclose(() => this.conectada.set(false));
    try {
      await conexion.start();
      if (version !== this.generacion) {
        await conexion.stop();
        return;
      }
      this.conectada.set(true);
      this.cargar(1);
    } catch {
      if (version === this.generacion)
        this.error.set(
          "Los avisos en vivo están desconectados. Puede actualizar la lista o reintentar la conexión.",
        );
    }
  }
  async detener(): Promise<void> {
    this.generacion++;
    const anterior = this.conexion;
    this.conexion = null;
    this.conectada.set(false);
    this.centro.set({ totalNoLeidas: 0, elementos: [] });
    if (anterior) await anterior.stop();
  }
  cargar(pagina = 1): void {
    const usuarioId = this.autenticacion.usuario()?.id;
    if (!usuarioId || pagina < 1) return;
    this.http
      .get<
        IRespuesta<ICentroNotificaciones>
      >(`${environment.apiUrl}/Notificaciones`, { params: { pagina } })
      .subscribe({
        next: (respuesta) => {
          if (this.autenticacion.usuario()?.id !== usuarioId) return;
          this.centro.set(extraerDatos(respuesta));
          this.pagina = pagina;
          this.error.set("");
        },
        error: () =>
          this.error.set(
            "No se pudieron consultar los avisos. Revise su conexión.",
          ),
      });
  }
  leer(id: number): void {
    this.http
      .patch<
        IRespuesta<boolean>
      >(`${environment.apiUrl}/Notificaciones/${id}/leida`, null)
      .subscribe({
        next: () => this.cargar(this.pagina),
        error: () =>
          this.error.set("No se pudo marcar el aviso. Intente nuevamente."),
      });
  }
}
