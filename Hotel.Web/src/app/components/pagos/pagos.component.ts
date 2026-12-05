import { DatePipe } from '@angular/common';
import { Component, DestroyRef, inject, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { catchError, finalize, forkJoin, of, switchMap } from 'rxjs';
import {
  ABONO_CONFIRMADO, ESTADO_PAGO, IAbono, IPago, nombreMetodoPago, saldoPago
} from '../../modelo/finanzas';
import { ESTADO_RESERVACION, IReservacion } from '../../modelo/reservacion';
import { ColonesPipe } from '../../pipes/colones.pipe';
import { AutenticacionService } from '../../services/autenticacion.service';
import { FinanzasService } from '../../services/finanzas.service';
import { ReservacionService } from '../../services/reservacion.service';
import { mensajeErrorApi } from '../../services/respuesta-api';
import { SelectorReservacionComponent } from '../selector-reservacion/selector-reservacion.component';

@Component({
  selector: 'app-pagos',
  standalone: true,
  imports: [ReactiveFormsModule, DatePipe, ColonesPipe, RouterLink, SelectorReservacionComponent],
  templateUrl: './pagos.component.html',
  styleUrls: ['../compartido/pantalla.css']
})
export class PagosComponent {
  private readonly finanzas = inject(FinanzasService);
  private readonly reservaciones = inject(ReservacionService);
  private readonly autenticacion = inject(AutenticacionService);
  private readonly constructorFormulario = inject(FormBuilder);
  private readonly destruir = inject(DestroyRef);
  private readonly selector = viewChild(SelectorReservacionComponent);

  readonly inicialId = Number(inject(ActivatedRoute).snapshot.queryParamMap.get('reservacion')) || null;
  readonly puedeRegistrar = this.autenticacion.tienePermiso('Pagos.Registrar');
  readonly puedeReversar = this.autenticacion.tienePermiso('Pagos.Reversar');
  readonly formularioReverso = this.constructorFormulario.nonNullable.group({
    motivo: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(300)]]
  });

  seleccionada: IReservacion | null = null;
  pago: IPago | null = null;
  abonos: IAbono[] = [];
  abonoAReversar: IAbono | null = null;

  cargando = false;
  guardando = false;
  error = '';
  mensaje = '';

  get ocupado(): boolean {
    return this.cargando || this.guardando;
  }

  get saldo(): number | null {
    return this.pago ? saldoPago(this.pago) : null;
  }

  /** Cuánto falta del anticipo; solo aplica a reservaciones pendientes de pago. */
  get anticipoPendiente(): number {
    if (!this.seleccionada || !this.pago || this.seleccionada.estadoReservacionId !== ESTADO_RESERVACION.pendientePago) {
      return 0;
    }
    return Math.max(0, Math.round((this.seleccionada.anticipoRequerido - this.pago.totalAbonado) * 100) / 100);
  }

  get puedeCobrar(): boolean {
    return this.puedeRegistrar && !!this.seleccionada
      && [1, 2, 3].includes(this.seleccionada.estadoReservacionId) && (this.saldo ?? 0) > 0;
  }

  get motivoInvalido(): boolean {
    const campo = this.formularioReverso.controls.motivo;
    return campo.touched && campo.invalid;
  }

  seleccionar(reservacion: IReservacion): void {
    if (this.ocupado) {
      return;
    }
    this.error = '';
    this.mensaje = '';
    this.abonoAReversar = null;
    this.seleccionada = reservacion;
    this.cargarCuenta(reservacion, true);
  }

  cerrar(): void {
    if (!this.ocupado) {
      this.seleccionada = null;
      this.pago = null;
      this.abonos = [];
      this.abonoAReversar = null;
      this.error = '';
      this.mensaje = '';
    }
  }

  prepararReverso(abono: IAbono): void {
    if (!this.reversable(abono) || this.ocupado) {
      return;
    }
    this.error = '';
    this.mensaje = '';
    this.abonoAReversar = abono;
    this.formularioReverso.reset();
  }

  confirmarReverso(): void {
    const abono = this.abonoAReversar;
    const reservacion = this.seleccionada;
    if (!abono || !reservacion || this.ocupado) {
      return;
    }
    this.formularioReverso.markAllAsTouched();
    if (this.formularioReverso.invalid) {
      return;
    }
    this.guardando = true;
    this.error = '';
    this.finanzas.reversarAbono(abono.id, this.formularioReverso.controls.motivo.value.trim()).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.guardando = false)
    ).subscribe({
      next: () => {
        this.abonoAReversar = null;
        this.mensaje = `Se reversó el abono de ${this.formatoMonto(abono.monto)}. El saldo de la cuenta se actualizó.`;
        this.cargarCuenta(reservacion, false);
      },
      error: error => {
        const mensaje = mensajeErrorApi(error, 'No se pudo reversar el abono.');
        this.error = mensaje.startsWith('La operación no cumple')
          ? 'No se pudo reversar el abono: ya fue reversado o pertenece a una factura emitida.'
          : mensaje;
      }
    });
  }

  reversable(abono: IAbono): boolean {
    return this.puedeReversar && abono.estado === ABONO_CONFIRMADO && !this.pago?.facturaId;
  }

  nombreMetodo(id: number): string {
    return nombreMetodoPago(id);
  }

  nombreEstadoPago(id: number): string {
    return ESTADO_PAGO[id] ?? `Estado #${id}`;
  }

  claseEstadoPago(id: number): string {
    return { 1: 'estado estado-pendiente', 2: 'estado estado-curso', 3: 'estado estado-confirmada' }[id] ?? 'estado estado-cerrada';
  }

  private cargarCuenta(reservacion: IReservacion, desplazar: boolean): void {
    this.cargando = true;
    forkJoin({
      reservacion: this.reservaciones.obtener(reservacion.id).pipe(catchError(() => of(reservacion))),
      pago: this.finanzas.obtenerPagoReservacion(reservacion.clienteId, reservacion.id)
    }).pipe(
      switchMap(({ reservacion: actual, pago }) => forkJoin({
        reservacion: of(actual),
        pago: of(pago),
        abonos: pago ? this.finanzas.listarAbonos(pago.id) : of<IAbono[]>([])
      })),
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargando = false)
    ).subscribe({
      next: ({ reservacion: actual, pago, abonos }) => {
        this.seleccionada = actual;
        this.pago = pago;
        // Los más recientes primero.
        this.abonos = [...abonos].sort((a, b) => b.fechaAbono.localeCompare(a.fechaAbono) || b.id - a.id);
        this.selector()?.actualizar(actual);
        if (desplazar) {
          setTimeout(() => document.getElementById('cuenta-titulo')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
        }
      },
      error: error => this.error = mensajeErrorApi(error, 'No se pudo consultar la cuenta de la reservación.')
    });
  }

  private formatoMonto(monto: number): string {
    return new Intl.NumberFormat('es-CR', { style: 'currency', currency: 'CRC' }).format(monto);
  }
}
