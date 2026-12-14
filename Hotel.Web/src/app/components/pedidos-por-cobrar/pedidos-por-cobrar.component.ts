import { DatePipe } from '@angular/common';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize } from 'rxjs';
import { METODOS_PAGO } from '../../modelo/finanzas';
import { IPedido, nombreModalidad } from '../../modelo/restaurante';
import { ColonesPipe } from '../../pipes/colones.pipe';
import { RestauranteService } from '../../services/restaurante.service';
import { mensajeErrorApi } from '../../services/respuesta-api';

// caja cobra aquí los pedidos que el cliente pidió pagar en el hotel
@Component({
  selector: 'app-pedidos-por-cobrar',
  standalone: true,
  imports: [ReactiveFormsModule, DatePipe, ColonesPipe],
  templateUrl: './pedidos-por-cobrar.component.html',
  styleUrls: ['../compartido/pantalla.css']
})
export class PedidosPorCobrarComponent implements OnInit {
  private readonly restaurante = inject(RestauranteService);
  private readonly destruir = inject(DestroyRef);
  private readonly constructorFormulario = inject(FormBuilder);

  readonly metodos = METODOS_PAGO;
  readonly modalidad = nombreModalidad;
  readonly formulario = this.constructorFormulario.nonNullable.group({
    metodoPagoId: [1, Validators.required],
    referencia: ['', Validators.maxLength(100)],
    ultimosDigitos: ['', Validators.pattern(/^(\d{4})?$/)]
  });

  pedidos: IPedido[] = [];
  seleccionado: IPedido | null = null;
  cargando = false;
  cobrando = false;
  error = '';
  errorCobro = '';
  mensaje = '';

  get metodoPago() {
    return METODOS_PAGO.find(metodo => metodo.id === this.formulario.controls.metodoPagoId.value) ?? METODOS_PAGO[0];
  }

  get referenciaInvalida(): boolean {
    const campo = this.formulario.controls.referencia;
    return campo.touched && (campo.invalid || (this.metodoPago.requiereReferencia && !campo.value.trim()));
  }

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    if (this.cargando) {
      return;
    }
    this.cargando = true;
    this.error = '';
    this.restaurante.listarPedidosPorCobrar().pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargando = false)
    ).subscribe({
      next: pedidos => {
        this.pedidos = pedidos;
        if (this.seleccionado && !pedidos.some(pedido => pedido.id === this.seleccionado?.id)) {
          this.seleccionado = null;
        }
      },
      error: error => this.error = mensajeErrorApi(error, 'No se pudieron consultar los pedidos por cobrar.')
    });
  }

  seleccionar(pedido: IPedido): void {
    if (this.cobrando) {
      return;
    }
    this.seleccionado = pedido;
    this.errorCobro = '';
    this.mensaje = '';
    this.formulario.reset({ metodoPagoId: 1, referencia: '', ultimosDigitos: '' });
  }

  cancelar(): void {
    if (!this.cobrando) {
      this.seleccionado = null;
    }
  }

  cobrar(): void {
    const pedido = this.seleccionado;
    if (!pedido || this.cobrando) {
      return;
    }
    this.formulario.markAllAsTouched();
    this.errorCobro = '';
    if (this.formulario.invalid || this.referenciaInvalida) {
      this.errorCobro = 'Revise los datos del pago.';
      return;
    }
    const valores = this.formulario.getRawValue();
    this.cobrando = true;
    this.restaurante.pagarPedido({
      pedidoId: pedido.id,
      metodoPagoId: valores.metodoPagoId,
      referencia: this.metodoPago.requiereReferencia ? valores.referencia.trim() : null,
      ultimosDigitos: this.metodoPago.pideDigitos && valores.ultimosDigitos ? valores.ultimosDigitos : null
    }).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cobrando = false)
    ).subscribe({
      next: factura => {
        this.mensaje = `Se cobró el pedido #${pedido.id}: factura ${factura.numeroFactura}.`;
        this.pedidos = this.pedidos.filter(registro => registro.id !== pedido.id);
        this.seleccionado = null;
      },
      error: error => {
        const estado = (error as { status?: number } | null)?.status;
        this.errorCobro = estado === 409
          ? 'El pedido ya fue pagado o ya existe un pago con esa referencia.'
          : mensajeErrorApi(error, 'No se pudo cobrar el pedido.');
      }
    });
  }
}
