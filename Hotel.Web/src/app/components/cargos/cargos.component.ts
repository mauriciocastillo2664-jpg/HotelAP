import { DatePipe } from '@angular/common';
import { Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { catchError, finalize, forkJoin, of } from 'rxjs';
import { PORCENTAJE_IVA } from '../../modelo/estadia';
import { ICargoAdicional, IPago, montoValido, saldoPago } from '../../modelo/finanzas';
import { ESTADO_RESERVACION, IReservacion } from '../../modelo/reservacion';
import { ColonesPipe } from '../../pipes/colones.pipe';
import { AutenticacionService } from '../../services/autenticacion.service';
import { FinanzasService } from '../../services/finanzas.service';
import { mensajeErrorApi } from '../../services/respuesta-api';
import { SelectorReservacionComponent } from '../selector-reservacion/selector-reservacion.component';

function montoConDecimales(control: AbstractControl<number | null>): ValidationErrors | null {
  return control.value === null || montoValido(control.value) ? null : { decimales: true };
}

function redondear(valor: number): number {
  return Math.round(valor * 100) / 100;
}

@Component({
  selector: 'app-cargos',
  standalone: true,
  imports: [ReactiveFormsModule, DatePipe, ColonesPipe, SelectorReservacionComponent],
  templateUrl: './cargos.component.html',
  styleUrls: ['../compartido/pantalla.css']
})
export class CargosComponent {
  private readonly finanzas = inject(FinanzasService);
  private readonly autenticacion = inject(AutenticacionService);
  private readonly constructorFormulario = inject(FormBuilder);
  private readonly destruir = inject(DestroyRef);

  readonly inicialId = Number(inject(ActivatedRoute).snapshot.queryParamMap.get('reservacion')) || null;
  readonly estadosConCargos: readonly number[] = [ESTADO_RESERVACION.enCurso];
  readonly porcentajeIva = PORCENTAJE_IVA;
  readonly puedeVerPagos = this.autenticacion.tienePermiso('Pagos.Leer');

  readonly formulario = this.constructorFormulario.group({
    concepto: this.constructorFormulario.nonNullable.control('', [Validators.required, Validators.maxLength(150)]),
    monto: this.constructorFormulario.control<number | null>(null, [Validators.required, Validators.min(0.01), montoConDecimales])
  });

  seleccionada: IReservacion | null = null;
  cargos: ICargoAdicional[] = [];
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

  /** Lo que el sistema cargará a la cuenta: el monto más el IVA. */
  get estimado(): { impuesto: number; total: number } | null {
    const monto = this.formulario.controls.monto.value;
    if (monto === null || monto <= 0 || !montoValido(monto)) {
      return null;
    }
    const impuesto = redondear(monto * PORCENTAJE_IVA / 100);
    return { impuesto, total: redondear(monto + impuesto) };
  }

  get totalCargos(): number {
    return redondear(this.cargos.reduce((suma, cargo) => suma + cargo.monto + cargo.impuesto, 0));
  }

  get conceptoInvalido(): boolean {
    const campo = this.formulario.controls.concepto;
    return campo.touched && (campo.invalid || !campo.value.trim());
  }

  get montoInvalido(): boolean {
    const campo = this.formulario.controls.monto;
    return campo.touched && campo.invalid;
  }

  seleccionar(reservacion: IReservacion): void {
    if (this.ocupado) {
      return;
    }
    this.error = '';
    this.mensaje = '';
    this.seleccionada = reservacion;
    this.cargos = [];
    this.pago = null;
    this.formulario.reset({ concepto: '', monto: null });
    this.cargarCuenta(reservacion, true);
  }

  cerrar(): void {
    if (!this.ocupado) {
      this.seleccionada = null;
      this.cargos = [];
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
    if (this.formulario.invalid || this.conceptoInvalido) {
      this.error = 'Revisá el concepto y el monto del cargo.';
      return;
    }
    const concepto = this.formulario.controls.concepto.value.trim();
    const monto = this.formulario.controls.monto.value ?? 0;
    const total = this.estimado?.total ?? monto;
    this.guardando = true;
    this.finanzas.registrarCargo(reservacion.id, concepto, monto).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.guardando = false)
    ).subscribe({
      next: () => {
        this.mensaje = `Se cargó «${concepto}» a la cuenta de ${reservacion.codigo} por ${new ColonesPipe().transform(total)} con IVA incluido.`;
        this.formulario.reset({ concepto: '', monto: null });
        this.cargarCuenta(reservacion, false);
      },
      error: error => {
        const mensaje = mensajeErrorApi(error, 'No se pudo registrar el cargo.');
        this.error = mensaje.startsWith('La operación no cumple')
          ? 'Solo se pueden registrar cargos a una estadía en curso (con check-in registrado).'
          : mensaje;
      }
    });
  }

  private cargarCuenta(reservacion: IReservacion, desplazar: boolean): void {
    this.cargando = true;
    forkJoin({
      cargos: this.finanzas.listarCargos(reservacion.id),
      pago: this.puedeVerPagos
        ? this.finanzas.obtenerPagoReservacion(reservacion.clienteId, reservacion.id).pipe(catchError(() => of(null)))
        : of(null)
    }).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargando = false)
    ).subscribe({
      next: ({ cargos, pago }) => {
        this.cargos = [...cargos].sort((a, b) => b.fecha.localeCompare(a.fecha) || b.id - a.id);
        this.pago = pago;
        if (desplazar) {
          setTimeout(() => document.getElementById('cargos-cuenta-titulo')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
        }
      },
      error: error => this.error = mensajeErrorApi(error, 'No se pudieron consultar los cargos de la reservación.')
    });
  }
}
