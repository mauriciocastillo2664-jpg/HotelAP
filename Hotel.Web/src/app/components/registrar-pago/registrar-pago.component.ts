import { DatePipe, LowerCasePipe } from '@angular/common';
import { Component, DestroyRef, OnInit, inject, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { catchError, finalize, forkJoin, of, switchMap } from 'rxjs';
import { IDetalleCuenta, IPago, METODOS_PAGO, montoValido, saldoPago } from '../../modelo/finanzas';
import { ESTADO_RESERVACION, IReservacion } from '../../modelo/reservacion';
import { ColonesPipe } from '../../pipes/colones.pipe';
import { AutenticacionService } from '../../services/autenticacion.service';
import { FinanzasService } from '../../services/finanzas.service';
import { ReservacionService } from '../../services/reservacion.service';
import { mensajeErrorApi } from '../../services/respuesta-api';
import { PedidosPorCobrarComponent } from '../pedidos-por-cobrar/pedidos-por-cobrar.component';
import { SelectorReservacionComponent } from '../selector-reservacion/selector-reservacion.component';

function montoConDecimales(control: AbstractControl<number | null>): ValidationErrors | null {
  return control.value === null || montoValido(control.value) ? null : { decimales: true };
}

interface ICobro {
  codigo: string;
  monto: number;
  saldo: number | null;
  confirmada: boolean;
}

@Component({
  selector: 'app-registrar-pago',
  standalone: true,
  imports: [ReactiveFormsModule, ColonesPipe, DatePipe, LowerCasePipe, RouterLink, SelectorReservacionComponent, PedidosPorCobrarComponent],
  templateUrl: './registrar-pago.component.html',
  styleUrls: ['../compartido/pantalla.css']
})
export class RegistrarPagoComponent implements OnInit {
  private readonly finanzas = inject(FinanzasService);
  private readonly reservaciones = inject(ReservacionService);
  private readonly autenticacion = inject(AutenticacionService);
  private readonly constructorFormulario = inject(FormBuilder);
  private readonly destruir = inject(DestroyRef);
  private readonly selector = viewChild(SelectorReservacionComponent);

  readonly inicialId = Number(inject(ActivatedRoute).snapshot.queryParamMap.get('reservacion')) || null;
  readonly metodos = METODOS_PAGO;
  readonly estadosCobrables = [ESTADO_RESERVACION.pendientePago, ESTADO_RESERVACION.confirmada, ESTADO_RESERVACION.enCurso];
  readonly puedeVerPagos = this.autenticacion.tienePermiso('Pagos.Leer');

  readonly formulario = this.constructorFormulario.group({
    monto: this.constructorFormulario.control<number | null>(null, [Validators.required, Validators.min(0.01), montoConDecimales]),
    metodoPagoId: this.constructorFormulario.nonNullable.control(1),
    referencia: this.constructorFormulario.nonNullable.control('', Validators.maxLength(100)),
    ultimosDigitos: this.constructorFormulario.nonNullable.control('', Validators.pattern(/^(\d{4})?$/))
  });

  seleccionada: IReservacion | null = null;
  pago: IPago | null = null;
  // si no se puede consultar, se cobra igual con el total y el saldo
  detalle: IDetalleCuenta | null = null;
  cobro: ICobro | null = null;
  cargando = false;
  guardando = false;
  error = '';

  get ocupado(): boolean {
    return this.cargando || this.guardando;
  }

  get metodo() {
    return METODOS_PAGO.find(metodo => metodo.id === this.formulario.controls.metodoPagoId.value) ?? METODOS_PAGO[0];
  }

  get saldo(): number | null {
    return this.pago ? saldoPago(this.pago) : null;
  }

  get anticipoPendiente(): number {
    if (!this.seleccionada || !this.pago || this.seleccionada.estadoReservacionId !== ESTADO_RESERVACION.pendientePago) {
      return 0;
    }
    return Math.max(0, Math.round((this.seleccionada.anticipoRequerido - this.pago.totalAbonado) * 100) / 100);
  }

  get montoInvalido(): boolean {
    const campo = this.formulario.controls.monto;
    return campo.touched && (campo.invalid || this.superaSaldo);
  }

  get superaSaldo(): boolean {
    const monto = this.formulario.controls.monto.value;
    return monto !== null && this.saldo !== null && monto > this.saldo;
  }

  get referenciaInvalida(): boolean {
    const campo = this.formulario.controls.referencia;
    return campo.touched && (campo.invalid || (this.metodo.requiereReferencia && !campo.value.trim()));
  }

  get digitosInvalidos(): boolean {
    const campo = this.formulario.controls.ultimosDigitos;
    return campo.touched && campo.invalid;
  }

  ngOnInit(): void {
    // se limpian los datos que el nuevo método no usa
    this.formulario.controls.metodoPagoId.valueChanges.pipe(takeUntilDestroyed(this.destruir)).subscribe(() => {
      if (!this.metodo.requiereReferencia) {
        this.formulario.controls.referencia.setValue('');
      }
      if (!this.metodo.pideDigitos) {
        this.formulario.controls.ultimosDigitos.setValue('');
      }
    });
  }

  seleccionar(reservacion: IReservacion): void {
    if (this.ocupado) {
      return;
    }
    this.error = '';
    this.cobro = null;
    this.seleccionada = reservacion;
    this.pago = null;
    this.detalle = null;
    this.formulario.reset({ monto: null, metodoPagoId: 1, referencia: '', ultimosDigitos: '' });
    this.cargarCuenta(reservacion, true);
  }

  cerrar(): void {
    if (!this.ocupado) {
      this.seleccionada = null;
      this.pago = null;
      this.detalle = null;
      this.error = '';
    }
  }

  usarMonto(monto: number): void {
    this.formulario.controls.monto.setValue(monto);
    this.formulario.controls.monto.markAsTouched();
  }

  registrar(): void {
    const reservacion = this.seleccionada;
    if (!reservacion || this.ocupado) {
      return;
    }
    this.formulario.markAllAsTouched();
    this.error = '';
    if (this.formulario.invalid || this.superaSaldo || this.referenciaInvalida) {
      this.error = this.superaSaldo ? 'El monto no puede ser mayor que el saldo pendiente.' : 'Revise los datos del pago.';
      return;
    }
    const valores = this.formulario.getRawValue();
    const monto = valores.monto ?? 0;
    this.guardando = true;
    this.finanzas.registrarAbono({
      reservacionId: reservacion.id,
      monto,
      metodoPagoId: valores.metodoPagoId,
      referencia: this.metodo.requiereReferencia ? valores.referencia.trim() : null,
      ultimosDigitos: this.metodo.pideDigitos && valores.ultimosDigitos ? valores.ultimosDigitos : null
    }).pipe(
      switchMap(() => forkJoin({
        reservacion: this.reservaciones.obtener(reservacion.id).pipe(catchError(() => of(reservacion))),
        pago: this.consultarPago(reservacion)
      })),
      takeUntilDestroyed(this.destruir),
      finalize(() => this.guardando = false)
    ).subscribe({
      next: ({ reservacion: actual, pago }) => {
        this.cobro = {
          codigo: actual.codigo,
          monto,
          saldo: pago ? saldoPago(pago) : null,
          confirmada: reservacion.estadoReservacionId === ESTADO_RESERVACION.pendientePago
            && actual.estadoReservacionId === ESTADO_RESERVACION.confirmada
        };
        this.seleccionada = actual;
        this.pago = pago;
        this.formulario.reset({ monto: null, metodoPagoId: valores.metodoPagoId, referencia: '', ultimosDigitos: '' });
        this.selector()?.actualizar(actual);
      },
      error: error => {
        const estado = (error as { status?: number } | null)?.status;
        const mensaje = mensajeErrorApi(error, 'No se pudo registrar el pago.');
        this.error = estado === 409
          ? 'Ya existe un pago registrado con esa referencia. Revise el comprobante.'
          : mensaje.startsWith('La operación no cumple')
            ? 'No se pudo registrar el pago. Revise que el monto no supere el saldo y que la reservación siga activa.'
            : mensaje;
        // otro cobro pudo cambiar el saldo, se vuelve a consultar
        this.cargarCuenta(reservacion, false);
      }
    });
  }

  private cargarCuenta(reservacion: IReservacion, desplazar: boolean): void {
    this.cargando = true;
    forkJoin({
      pago: this.consultarPago(reservacion),
      detalle: this.puedeVerPagos
        ? this.finanzas.obtenerDetalleCuenta(reservacion.id).pipe(catchError(() => of(null)))
        : of(null)
    }).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargando = false)
    ).subscribe(({ pago, detalle }) => {
      this.pago = pago;
      this.detalle = detalle;
      if (desplazar) {
        setTimeout(() => document.getElementById('cobro-titulo')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      }
    });
  }

  private consultarPago(reservacion: IReservacion) {
    return this.puedeVerPagos
      ? this.finanzas.obtenerPagoReservacion(reservacion.clienteId, reservacion.id).pipe(catchError(() => of(null)))
      : of(null);
  }
}
