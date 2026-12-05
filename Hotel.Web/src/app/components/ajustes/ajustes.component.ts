import { DatePipe } from '@angular/common';
import { Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { catchError, finalize, forkJoin, of } from 'rxjs';
import { IAjusteCuenta, IPago, montoValido, saldoPago } from '../../modelo/finanzas';
import { ESTADO_RESERVACION, IReservacion } from '../../modelo/reservacion';
import { ColonesPipe } from '../../pipes/colones.pipe';
import { AutenticacionService } from '../../services/autenticacion.service';
import { FinanzasService } from '../../services/finanzas.service';
import { mensajeErrorApi } from '../../services/respuesta-api';
import { SelectorReservacionComponent } from '../selector-reservacion/selector-reservacion.component';

function montoConDecimales(control: AbstractControl<number | null>): ValidationErrors | null {
  return control.value === null || montoValido(control.value) ? null : { decimales: true };
}

export type TipoAjuste = 'cargo' | 'rebaja';

@Component({
  selector: 'app-ajustes',
  standalone: true,
  imports: [ReactiveFormsModule, DatePipe, ColonesPipe, SelectorReservacionComponent],
  templateUrl: './ajustes.component.html',
  styleUrls: ['../compartido/pantalla.css']
})
export class AjustesComponent {
  private readonly finanzas = inject(FinanzasService);
  private readonly autenticacion = inject(AutenticacionService);
  private readonly constructorFormulario = inject(FormBuilder);
  private readonly destruir = inject(DestroyRef);

  readonly inicialId = Number(inject(ActivatedRoute).snapshot.queryParamMap.get('reservacion')) || null;
  readonly estadosAjustables: readonly number[] = [
    ESTADO_RESERVACION.pendientePago, ESTADO_RESERVACION.confirmada, ESTADO_RESERVACION.enCurso
  ];
  readonly puedeVerPagos = this.autenticacion.tienePermiso('Pagos.Leer');

  readonly formulario = this.constructorFormulario.group({
    tipo: this.constructorFormulario.nonNullable.control<TipoAjuste>('rebaja'),
    monto: this.constructorFormulario.control<number | null>(null, [Validators.required, Validators.min(0.01), montoConDecimales]),
    motivo: this.constructorFormulario.nonNullable.control('', [Validators.required, Validators.maxLength(300)])
  });

  seleccionada: IReservacion | null = null;
  ajustes: IAjusteCuenta[] = [];
  pago: IPago | null = null;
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

  get esRebaja(): boolean {
    return this.formulario.controls.tipo.value === 'rebaja';
  }

  /** Una rebaja no puede dejar la cuenta con saldo negativo. */
  get superaSaldo(): boolean {
    const monto = this.formulario.controls.monto.value;
    return this.esRebaja && monto !== null && this.saldo !== null && monto > this.saldo;
  }

  get saldoResultante(): number | null {
    const monto = this.formulario.controls.monto.value;
    if (this.saldo === null || monto === null || monto <= 0 || !montoValido(monto)) {
      return null;
    }
    return Math.round((this.saldo + (this.esRebaja ? -monto : monto)) * 100) / 100;
  }

  get totalAjustes(): number {
    return Math.round(this.ajustes.reduce((suma, ajuste) => suma + ajuste.monto, 0) * 100) / 100;
  }

  get montoInvalido(): boolean {
    const campo = this.formulario.controls.monto;
    return campo.touched && (campo.invalid || this.superaSaldo);
  }

  get motivoInvalido(): boolean {
    const campo = this.formulario.controls.motivo;
    return campo.touched && (campo.invalid || !campo.value.trim());
  }

  seleccionar(reservacion: IReservacion): void {
    if (this.ocupado) {
      return;
    }
    this.error = '';
    this.mensaje = '';
    this.seleccionada = reservacion;
    this.ajustes = [];
    this.pago = null;
    this.formulario.reset({ tipo: 'rebaja', monto: null, motivo: '' });
    this.cargarCuenta(reservacion, true);
  }

  cerrar(): void {
    if (!this.ocupado) {
      this.seleccionada = null;
      this.ajustes = [];
      this.pago = null;
      this.error = '';
      this.mensaje = '';
    }
  }

  registrar(): void {
    const reservacion = this.seleccionada;
    if (!reservacion || this.ocupado) {
      return;
    }
    this.formulario.markAllAsTouched();
    this.error = '';
    this.mensaje = '';
    if (this.formulario.invalid || this.motivoInvalido || this.superaSaldo) {
      this.error = this.superaSaldo
        ? 'La rebaja no puede ser mayor que el saldo pendiente de la cuenta.'
        : 'Revisá el monto y el motivo del ajuste.';
      return;
    }
    const valores = this.formulario.getRawValue();
    const monto = valores.monto ?? 0;
    const motivo = valores.motivo.trim();
    const esRebaja = this.esRebaja;
    this.guardando = true;
    this.finanzas.registrarAjuste(reservacion.id, esRebaja ? -monto : monto, motivo).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.guardando = false)
    ).subscribe({
      next: () => {
        const texto = new ColonesPipe().transform(monto);
        this.mensaje = esRebaja
          ? `Se autorizó una rebaja de ${texto} en la cuenta de ${reservacion.codigo}.`
          : `Se autorizó un cargo de ${texto} en la cuenta de ${reservacion.codigo}.`;
        this.formulario.reset({ tipo: valores.tipo, monto: null, motivo: '' });
        this.cargarCuenta(reservacion, false);
      },
      error: error => {
        const mensaje = mensajeErrorApi(error, 'No se pudo registrar el ajuste.');
        this.error = mensaje.startsWith('La operación no cumple')
          ? 'No se pudo registrar el ajuste. La reservación debe seguir activa y una rebaja no puede superar el saldo.'
          : mensaje;
        this.cargarCuenta(reservacion, false);
      }
    });
  }

  private cargarCuenta(reservacion: IReservacion, desplazar: boolean): void {
    this.cargando = true;
    forkJoin({
      ajustes: this.finanzas.listarAjustes(reservacion.id),
      pago: this.puedeVerPagos
        ? this.finanzas.obtenerPagoReservacion(reservacion.clienteId, reservacion.id).pipe(catchError(() => of(null)))
        : of(null)
    }).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargando = false)
    ).subscribe({
      next: ({ ajustes, pago }) => {
        this.ajustes = [...ajustes].sort((a, b) => b.fecha.localeCompare(a.fecha) || b.id - a.id);
        this.pago = pago;
        if (desplazar) {
          setTimeout(() => document.getElementById('ajustes-cuenta-titulo')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
        }
      },
      error: error => this.error = mensajeErrorApi(error, 'No se pudieron consultar los ajustes de la reservación.')
    });
  }
}
