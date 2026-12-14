import { DatePipe } from "@angular/common";
import {
  Component,
  DestroyRef,
  OnInit,
  HostListener,
  inject,
} from "@angular/core";
import { FormsModule } from "@angular/forms";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { finalize } from "rxjs";
import {
  IMesaDisponible,
  IReservaMesa,
  ISolicitudMesa,
} from "../../models/operaciones-hotel";
import { AutenticacionService } from "../../services/autenticacion.service";
import { MesasService } from "../../services/mesas.service";
import { mensajeErrorApi } from "../../services/respuesta-api";
@Component({
  standalone: true,
  imports: [FormsModule, DatePipe],
  templateUrl: "./mesas.component.html",
  styleUrl: "./mesas.component.css",
})
export class MesasComponent implements OnInit {
  private readonly servicio = inject(MesasService);
  private readonly destruir = inject(DestroyRef);
  readonly autenticacion = inject(AutenticacionService);
  readonly hoy = new Date(Date.now() - 6 * 3600000).toISOString().slice(0, 10);
  fecha = this.hoy;
  hora = "19:00";
  minutos = 90;
  personas = 2;
  observaciones = "";
  motivo = "";
  mesas: IMesaDisponible[] = [];
  reservas: IReservaMesa[] = [];
  seleccion: IMesaDisponible | null = null;
  solicitud: ISolicitudMesa | null = null;
  pagina = 1;
  ocupado = false;
  enLinea = navigator.onLine;
  @HostListener("window:online") conectado(): void {
    this.enLinea = true;
  }
  @HostListener("window:offline") desconectado(): void {
    this.enLinea = false;
  }
  error = "";
  mensaje = "";
  get personal(): boolean {
    return this.autenticacion.tienePermiso("Pedidos.Gestionar");
  }
  get huesped(): boolean {
    return this.autenticacion.usuario()?.clienteId != null
      && this.autenticacion.tienePermiso("Pedidos.Propios");
  }
  ngOnInit(): void {
    this.listar();
  }
  listar(): void {
    if (this.ocupado) return;
    this.ocupado = true;
    this.servicio
      .listar(this.fecha, this.pagina)
      .pipe(
        takeUntilDestroyed(this.destruir),
        finalize(() => (this.ocupado = false)),
      )
      .subscribe({
        next: (datos) => (this.reservas = datos),
        error: (error) =>
          (this.error = mensajeErrorApi(
            error,
            "No se pudieron consultar las reservas.",
          )),
      });
  }
  buscar(): void {
    if (this.ocupado) return;
    this.error = "";
    this.mensaje = "";
    this.seleccion = null;
    this.solicitud = null;
    this.ocupado = true;
    this.servicio
      .disponibles(
        `${this.fecha}T${this.hora}:00-06:00`,
        this.minutos,
        this.personas,
      )
      .pipe(
        takeUntilDestroyed(this.destruir),
        finalize(() => (this.ocupado = false)),
      )
      .subscribe({
        next: (datos) => {
          this.mesas = datos;
          if (!datos.length)
            this.mensaje = "No hay mesas libres para ese horario.";
        },
        error: (error) =>
          (this.error = mensajeErrorApi(
            error,
            "No se pudo consultar la disponibilidad.",
          )),
      });
  }
  elegir(mesa: IMesaDisponible): void {
    this.seleccion = mesa;
    this.solicitud = {
      mesaId: mesa.id,
      solicitudId: crypto.randomUUID(),
      inicio: `${this.fecha}T${this.hora}:00-06:00`,
      duracionMinutos: this.minutos,
      personas: this.personas,
      observaciones: this.observaciones.trim() || null,
    };
  }
  confirmar(): void {
    const solicitud = this.solicitud;
    if (!solicitud || this.ocupado || !navigator.onLine) return;
    this.ocupado = true;
    this.error = "";
    this.servicio
      .reservar(solicitud)
      .pipe(
        takeUntilDestroyed(this.destruir),
        finalize(() => (this.ocupado = false)),
      )
      .subscribe({
        next: (id) => {
          this.mensaje = `Reserva de mesa #${id} procesada. Revise su estado actualizado en la lista.`;
          this.solicitud = null;
          this.seleccion = null;
          this.mesas = [];
          this.ocupado = false;
          this.listar();
        },
        error: (error) => {
          this.error = mensajeErrorApi(
            error,
            "No se confirmó la respuesta. Reintente aquí para evitar duplicados.",
          );
          if (error.status === 409) {
            this.solicitud = null;
            this.seleccion = null;
            this.mesas = [];
          }
        },
      });
  }
  cambiar(reserva: IReservaMesa, estado: string): void {
    if (this.ocupado || !this.motivo.trim()) {
      this.error = "Escriba el motivo antes de cambiar una reserva.";
      return;
    }
    this.ocupado = true;
    this.error = "";
    this.servicio
      .cambiar(reserva, estado, this.motivo.trim())
      .pipe(
        takeUntilDestroyed(this.destruir),
        finalize(() => (this.ocupado = false)),
      )
      .subscribe({
        next: () => {
          this.mensaje = "Reserva actualizada.";
          this.motivo = "";
          this.ocupado = false;
          this.listar();
        },
        error: (error) =>
          (this.error = mensajeErrorApi(
            error,
            "La reserva pudo cambiar. Actualice antes de reintentar.",
          )),
      });
  }
  paginaNueva(salto: number): void {
    this.pagina += salto;
    this.listar();
  }
}
