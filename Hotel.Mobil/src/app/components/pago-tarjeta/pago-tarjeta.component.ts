import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  DestroyRef,
  EventEmitter,
  Input,
  OnChanges,
  OnInit,
  Output,
  inject
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize } from 'rxjs';
import {
  IComprobantePagoSimulado,
  IPagoSimulado,
  TipoPagoAplicacion
} from '../../models/pago-simulado';
import { ColonesPipe } from '../../pipes/colones.pipe';
import { ConectividadService } from '../../services/conectividad.service';
import { PagoSimuladoService } from '../../services/pago-simulado.service';
import { mensajeErrorApi } from '../../services/respuesta-api';
import { numeroTarjetaValido, vencimientoValido } from './validacion-tarjeta';

@Component({
  selector: 'app-pago-tarjeta',
  standalone: true,
  imports: [ReactiveFormsModule, ColonesPipe],
  templateUrl: './pago-tarjeta.component.html',
  styleUrl: './pago-tarjeta.component.css'
})
export class PagoTarjetaComponent implements OnInit, OnChanges {
  @Input() reservacionId = 0;
  @Input() pedidoId = 0;
  @Input() saldo = 0;
  @Input() anticipo = 0;
  @Input() bloqueado = false;
  @Output() pagado = new EventEmitter<IComprobantePagoSimulado>();
  @Output() actualizar = new EventEmitter<void>();
  @Output() pagandoChange = new EventEmitter<boolean>();
  private readonly servicio = inject(PagoSimuladoService);
  private readonly destruir = inject(DestroyRef);
  readonly conectividad = inject(ConectividadService);
  readonly formulario = inject(FormBuilder).nonNullable.group({
    titular: [
      '',
      [Validators.required, Validators.minLength(3), Validators.maxLength(80)]
    ],
    numero: ['', Validators.required],
    vencimiento: ['', Validators.required],
    codigo: ['', [Validators.required, Validators.pattern(/^\d{3,4}$/)]]
  });
  habilitado = false;
  cargandoConfiguracion = true;
  pantalla: 'opciones' | 'tarjeta' | 'recepcion' = 'opciones';
  tipo: TipoPagoAplicacion = 'saldo';
  solicitud: IPagoSimulado | null = null;
  procesando = false;
  error = '';
  private origenActual = '';

  get monto(): number {
    return (
      this.solicitud?.montoEsperado ??
      (this.tipo === 'anticipo' ? this.anticipo : this.saldo)
    );
  }

  ngOnInit(): void {
    if (!this.solicitud) {
      this.tipo = this.pedidoId
        ? 'pedido'
        : this.anticipo > 0 && this.anticipo < this.saldo
          ? 'anticipo'
          : 'saldo';
    }
    this.servicio
      .configuracion()
      .pipe(takeUntilDestroyed(this.destruir))
      .subscribe({
        next: (respuesta) => {
          this.habilitado = respuesta.habilitado;
          this.cargandoConfiguracion = false;
        },
        error: () => {
          this.habilitado = false;
          this.cargandoConfiguracion = false;
        }
      });
  }

  ngOnChanges(): void {
    const origen = `${this.reservacionId}:${this.pedidoId}`;
    if (origen !== this.origenActual) {
      this.origenActual = origen;
      this.formulario.reset();
      this.pantalla = 'opciones';
      this.error = '';
      this.tipo = this.pedidoId
        ? 'pedido'
        : this.anticipo > 0 && this.anticipo < this.saldo
          ? 'anticipo'
          : 'saldo';
    }
    const pendiente = this.servicio.pendiente(
      this.reservacionId,
      this.pedidoId
    );
    if (this.solicitud && this.solicitud !== pendiente) {
      this.formulario.reset();
      this.pantalla = 'opciones';
      this.error = '';
    }
    this.solicitud = pendiente;
    if (pendiente) {
      this.tipo = pendiente.tipo;
      this.pantalla = 'tarjeta';
    } else if (this.pedidoId || this.anticipo <= 0) {
      this.tipo = this.pedidoId ? 'pedido' : 'saldo';
    }
  }

  abrirTarjeta(): void {
    if (!this.bloqueado && !this.procesando) {
      this.error = '';
      this.pantalla = 'tarjeta';
    }
  }

  elegirRecepcion(): void {
    if (!this.bloqueado && !this.procesando) {
      this.formulario.reset();
      this.pantalla = 'recepcion';
      this.error = '';
    }
  }

  volver(): void {
    if (!this.procesando) {
      this.formulario.reset();
      this.pantalla = 'opciones';
      this.error = '';
    }
  }

  cambiarTipo(tipo: TipoPagoAplicacion): void {
    if (!this.solicitud && !this.procesando) {
      this.tipo = tipo;
    }
  }

  confirmar(): void {
    if (this.procesando || this.bloqueado || !this.conectividad.enLinea()) {
      return;
    }
    if (!this.solicitud) {
      this.formulario.markAllAsTouched();
      const tarjeta = this.formulario.getRawValue();
      if (this.formulario.invalid || tarjeta.titular.trim().length < 3) {
        this.error = 'Complete el nombre en la tarjeta y un código de seguridad de 3 o 4 dígitos.';
        return;
      }
      if (!numeroTarjetaValido(tarjeta.numero)) {
        this.error = 'Ingrese un número de tarjeta de entre 13 y 19 dígitos.';
        return;
      }
      if (!vencimientoValido(tarjeta.vencimiento)) {
        this.error = 'Ingrese un vencimiento vigente en formato MM/AA, por ejemplo 12/29.';
        return;
      }
      this.solicitud = this.servicio.preparar(
        this.reservacionId,
        this.pedidoId,
        this.tipo,
        this.monto
      );
    }
    // Borra los campos antes de enviar la solicitud; no se guardan ni se envían al servidor.
    this.formulario.reset();
    const solicitud = this.solicitud;
    this.procesando = true;
    this.pagandoChange.emit(true);
    this.error = '';
    this.servicio
      .confirmar(solicitud)
      .pipe(
        takeUntilDestroyed(this.destruir),
        finalize(() => {
          this.procesando = false;
          this.pagandoChange.emit(false);
        })
      )
      .subscribe({
        next: (comprobante) => {
          this.servicio.finalizar(solicitud);
          this.solicitud = null;
          this.pantalla = 'opciones';
          this.procesando = false;
          this.pagandoChange.emit(false);
          this.pagado.emit(comprobante);
        },
        error: (error: HttpErrorResponse) => {
          this.error = mensajeErrorApi(
            error,
            'No pudimos confirmar el resultado. Reintente esta misma operación para evitar pagos duplicados.'
          );
          this.procesando = false;
          this.pagandoChange.emit(false);
          if ([400, 403, 404, 409, 503].includes(error.status)) {
            this.servicio.finalizar(solicitud);
            this.solicitud = null;
            this.pantalla = 'opciones';
            this.actualizar.emit();
          }
        }
      });
  }
}
