import { Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { IonContent } from '@ionic/angular/standalone';
import { Observable, finalize, forkJoin, switchMap, throwError } from 'rxjs';
import { IHabitacion } from '../../models/habitacion';
import { ESTADO_PEDIDO, IDetallePedido, IPedido, nombreEstadoPedido } from '../../models/restaurante';
import { AutenticacionService } from '../../services/autenticacion.service';
import { HabitacionService } from '../../services/habitacion.service';
import { RestauranteService } from '../../services/restaurante.service';
import { mensajeErrorApi } from '../../services/respuesta-api';

@Component({
  standalone: true,
  host: { class: 'ion-page' },
  imports: [IonContent],
  templateUrl: './personal.component.html',
  styles: [`
    main { max-width: 40rem; margin: auto; padding: 1.25rem; }
    section { display: grid; gap: 0.8rem; margin-block: 1rem; }
    input, button { min-height: 44px; padding: 0.6rem; border-radius: 0.6rem; }
    input { width: 100%; border: 1px solid #748783; }
    button { color: white; background: #145349; }
    button:disabled { opacity: 0.65; }
    [role="alert"] { color: #a32b22; }
  `]
})
export class PersonalComponent {
  private readonly sesion = inject(AutenticacionService);
  private readonly habitaciones = inject(HabitacionService);
  private readonly restaurante = inject(RestauranteService);
  private readonly destruir = inject(DestroyRef);
  readonly servicio = this.sesion.tienePermiso('Pedidos.Gestionar');
  readonly limpieza = this.sesion.tienePermiso('Habitaciones.Leer')
    && this.sesion.tienePermiso('Habitaciones.CambiarEstado');
  readonly nombreEstado = nombreEstadoPedido;
  pedido: IPedido | null = null;
  lineas: IDetallePedido[] = [];
  cuarto: IHabitacion | null = null;
  ocupado = false;
  mensaje = '';
  error = '';

  get siguiente(): number | null {
    switch (this.pedido?.estadoPedidoId) {
      case ESTADO_PEDIDO.pendiente: return ESTADO_PEDIDO.confirmado;
      case ESTADO_PEDIDO.listo: return ESTADO_PEDIDO.enCamino;
      case ESTADO_PEDIDO.enCamino: return ESTADO_PEDIDO.entregado;
      default: return null;
    }
  }

  consultarPedido(id: number): void {
    if (!this.servicio || this.ocupado) return;
    this.pedido = null;
    if (!Number.isSafeInteger(id) || id < 1) {
      this.error = 'Ingrese un número de pedido válido.';
      return;
    }
    this.ejecutar(forkJoin({
      pedido: this.restaurante.obtenerPedido(id),
      lineas: this.restaurante.listarDetalles(id)
    }), datos => {
      this.pedido = datos.pedido;
      this.lineas = datos.lineas;
    });
  }

  avanzar(): void {
    const estado = this.siguiente;
    const pedido = this.pedido;
    if (!pedido || !estado || !this.servicio) return;
    this.ejecutar(this.restaurante.cambiarEstado(pedido.id, estado), () => {
      this.pedido = null;
      this.mensaje = 'Pedido #' + pedido.id + ' · ' + nombreEstadoPedido(estado);
    });
  }

  consultarCuarto(numero: string): void {
    if (!this.limpieza || this.ocupado) return;
    this.cuarto = null;
    const texto = numero.trim();
    if (!texto) {
      this.error = 'Ingrese el número de habitación.';
      return;
    }
    this.ejecutar(this.habitaciones.buscar(texto), lista => {
      const cuarto = lista.find(h => h.activo && h.numero.toUpperCase() === texto.toUpperCase());
      if (cuarto?.estadoHabitacionId === 4) {
        this.cuarto = cuarto;
      } else {
        this.mensaje = 'No se encontró esa habitación en limpieza.';
      }
    });
  }

  finalizarLimpieza(): void {
    const cuarto = this.cuarto;
    if (!this.limpieza || !cuarto) return;
    this.ejecutar(this.habitaciones.obtener(cuarto.id).pipe(
      switchMap(actual => actual.estadoHabitacionId === 4 && actual.rowVersion === cuarto.rowVersion
        ? this.habitaciones.cambiarEstado(cuarto.id, 1, 'Limpieza finalizada desde el móvil')
        : throwError(() => new Error('La habitación cambió. Vuelva a consultarla.')))
    ), () => {
      this.cuarto = null;
      this.mensaje = 'Habitación ' + cuarto.numero + ' disponible.';
    });
  }

  salir(): void {
    this.ejecutar(this.sesion.cerrarSesion(), () => undefined);
  }

  private ejecutar<T>(operacion: Observable<T>, recibir: (valor: T) => void): void {
    if (this.ocupado) return;
    this.ocupado = true;
    this.mensaje = '';
    this.error = '';
    operacion.pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.ocupado = false)
    ).subscribe({
      next: recibir,
      error: error => {
        this.pedido = null;
        this.cuarto = null;
        this.error = mensajeErrorApi(error, 'No se pudo completar la operación. Vuelva a consultar.');
      }
    });
  }
}
