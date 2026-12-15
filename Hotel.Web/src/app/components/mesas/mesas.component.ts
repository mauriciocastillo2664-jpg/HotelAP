import { DatePipe } from '@angular/common';
import {
  Component,
  DestroyRef,
  OnInit,
  HostListener,
  inject,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import {
  IMesaDisponible,
  IReservaMesa,
  IReservacionActivaMesa,
  ISolicitudMesa,
} from '../../modelo/operaciones-hotel';
import { AutenticacionService } from '../../services/autenticacion.service';
import { MesasService } from '../../services/mesas.service';
import { mensajeErrorApi } from '../../services/respuesta-api';
@Component({
  standalone: true,
  imports: [FormsModule, DatePipe],
  templateUrl: './mesas.component.html',
  styleUrl: './mesas.component.css',
})
export class MesasComponent implements OnInit {
  private readonly servicio = inject(MesasService);
  private readonly destruir = inject(DestroyRef);
  readonly autenticacion = inject(AutenticacionService);
  readonly hoy = new Date(Date.now() - 6 * 3600000).toISOString().slice(0, 10);
  fecha = this.hoy;
  hora = '19:00';
  minutos = 90;
  personas = 2;
  observaciones = '';
  motivo = '';
  mesas: IMesaDisponible[] = [];
  reservas: IReservaMesa[] = [];
  seleccion: IMesaDisponible | null = null;
  solicitud: ISolicitudMesa | null = null;
  reservacionesActivas: IReservacionActivaMesa[] = [];
  reservacionId: number | null = null;
  cargandoReservaciones = false;
  pagina = 1;
  ocupado = false;
  enLinea = navigator.onLine;
  @HostListener('window:online') conectado(): void {
    this.enLinea = true;
  }
  @HostListener('window:offline') desconectado(): void {
    this.enLinea = false;
  }
  error = '';
  mensaje = '';
  get personal(): boolean {
    return this.autenticacion.tienePermiso('Pedidos.Gestionar');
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
            'No se pudieron consultar las reservas.',
          )),
      });
  }
  buscar(): void {
    if (this.ocupado) return;
    this.error = '';
    this.mensaje = '';
    this.volver();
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
            this.mensaje = 'No hay mesas libres para ese horario.';
        },
        error: (error) =>
          (this.error = mensajeErrorApi(
            error,
            'No se pudo consultar la disponibilidad.',
          )),
      });
  }
  elegir(mesa: IMesaDisponible): void {
    this.seleccion = mesa;
    this.reservacionId = null;
    this.reservacionesActivas = [];
    this.error = '';
    this.solicitud = {
      reservacionId: 0,
      mesaId: mesa.id,
      solicitudId: crypto.randomUUID(),
      inicio: `${this.fecha}T${this.hora}:00-06:00`,
      duracionMinutos: this.minutos,
      personas: this.personas,
      observaciones: null,
    };
    this.cargarReservaciones();
  }
  cargarReservaciones(): void {
    this.cargandoReservaciones = true;
    this.servicio
      .reservacionesActivas(this.fecha)
      .pipe(
        takeUntilDestroyed(this.destruir),
        finalize(() => (this.cargandoReservaciones = false)),
      )
      .subscribe({
        next: (datos) => {
          this.reservacionesActivas = datos;
          if (datos.length === 1) this.reservacionId = datos[0].reservacionId;
        },
        error: (error) =>
          (this.error = mensajeErrorApi(
            error,
            'No se pudieron consultar las reservaciones activas.',
          )),
      });
  }
  volver(): void {
    this.solicitud = null;
    this.seleccion = null;
    this.reservacionId = null;
    this.reservacionesActivas = [];
  }
  confirmar(): void {
    const reservacionId = this.reservacionId;
    if (!this.solicitud || !reservacionId || this.ocupado || !navigator.onLine) return;
    // misma solicitudId en un reintento para no duplicar la reserva
    const solicitud: ISolicitudMesa = {
      ...this.solicitud,
      reservacionId,
      observaciones: this.observaciones.trim() || null,
    };
    this.ocupado = true;
    this.error = '';
    this.servicio
      .reservar(solicitud)
      .pipe(
        takeUntilDestroyed(this.destruir),
        finalize(() => (this.ocupado = false)),
      )
      .subscribe({
        next: (id) => {
          this.mensaje = `Reserva de mesa #${id} confirmada. Puede verla en la lista de reservas del día.`;
          this.volver();
          this.observaciones = '';
          this.mesas = [];
          this.ocupado = false;
          this.listar();
        },
        error: (error) => {
          this.error = mensajeErrorApi(
            error,
            'No se confirmó la respuesta. Reintente aquí para evitar duplicados.',
          );
          if (error.status === 409) {
            this.volver();
            this.mesas = [];
          }
        },
      });
  }
  cambiar(reserva: IReservaMesa, estado: string): void {
    if (this.ocupado || !this.motivo.trim()) {
      this.error = 'Escriba el motivo antes de cambiar una reserva.';
      return;
    }
    this.ocupado = true;
    this.error = '';
    this.servicio
      .cambiar(reserva, estado, this.motivo.trim())
      .pipe(
        takeUntilDestroyed(this.destruir),
        finalize(() => (this.ocupado = false)),
      )
      .subscribe({
        next: () => {
          this.mensaje = 'Reserva actualizada.';
          this.motivo = '';
          this.ocupado = false;
          this.listar();
        },
        error: (error) =>
          (this.error = mensajeErrorApi(
            error,
            'La reserva pudo cambiar. Actualice antes de reintentar.',
          )),
      });
  }
  paginaNueva(salto: number): void {
    this.pagina += salto;
    this.listar();
  }
}
