import { ReservacionService } from '../../services/reservacion.service';
import { AfterViewInit, Component, DestroyRef, ElementRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { IMesaDisponible } from '../../models/operaciones-hotel';
import { IPedido } from '../../models/restaurante';
import { ColonesPipe } from '../../pipes/colones.pipe';
import { CarritoService } from '../../services/carrito.service';
import { ConectividadService } from '../../services/conectividad.service';
import { FotosHabitacionesService } from '../../services/fotos-habitaciones.service';
import { IPlatilloMenu, MenuHuespedService } from '../../services/menu-huesped.service';
import { MesasService } from '../../services/mesas.service';
import { mensajeErrorApi } from '../../services/respuesta-api';

function fechaDeseadaValida(control: AbstractControl): ValidationErrors | null {
  if (!control.value) {
    return null;
  }
  const valor = control.value as string;
  const fecha = Date.parse(`${valor}:00-06:00`);
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(valor) && Number.isFinite(fecha) && fecha > Date.now()
    ? null : { fechaInvalida: true };
}

@Component({
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, ColonesPipe],
  templateUrl: './restaurante.component.html',
  styleUrl: './restaurante.component.css'
})
export class RestauranteComponent implements OnInit, AfterViewInit {
  private readonly menu = inject(MenuHuespedService);
  private readonly destruir = inject(DestroyRef);
  private readonly elemento = inject(ElementRef<HTMLElement>);
  readonly carritoVisible = signal(false);
  readonly carrito = inject(CarritoService);
  readonly conectividad = inject(ConectividadService);
  readonly fotos = inject(FotosHabitacionesService);
  readonly formulario = inject(FormBuilder).nonNullable.group({
    modalidad: [this.carrito.datosEntrega().modalidad, Validators.required],
    cargarAHabitacion: [this.carrito.datosEntrega().cargarAHabitacion],
    fechaHoraDeseada: [this.carrito.datosEntrega().fechaHoraDeseada, fechaDeseadaValida],
    // deja espacio para el prefijo de la mesa dentro de los 300 caracteres
    instrucciones: [this.carrito.datosEntrega().instrucciones, Validators.maxLength(270)],
    codigoDescuento: [this.carrito.datosEntrega().codigoDescuento, Validators.maxLength(20)],
    mesa: [this.carrito.datosEntrega().mesa]
  });
  private readonly mesasServicio = inject(MesasService);
  mesas: IMesaDisponible[] = [];
  errorMesas = '';

  platillos: IPlatilloMenu[] = [];
  pagina = 1;
  hayMas = false;
  cargando = false;
  errorMenu = '';
  errorPedido = '';
  aviso = '';
  pedidoConfirmado: IPedido | null = null;

  private readonly reservaciones = inject(ReservacionService);
  todoIncluidoActivo = false;
  coberturaConsultada = false;

  consultandoCobertura = false;
  estadiaActiva = false;
  errorCobertura = '';

  consultarCobertura(): void {
    if (this.consultandoCobertura || !this.conectividad.enLinea()) {
      return;
    }
    this.consultandoCobertura = true;
    this.coberturaConsultada = false;
    this.errorCobertura = '';
    this.errorPedido = '';
    this.reservaciones.listarTodas().pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.consultandoCobertura = false)
    ).subscribe({
      next: reservas => {
        this.estadiaActiva = reservas.some(r => r.estadoReservacionId === 3);
        this.todoIncluidoActivo = reservas.some(r => r.todoIncluido && r.estadoReservacionId === 3);
        this.coberturaConsultada = true;
        if (!this.carrito.resultadoIncierto() && !this.carrito.enviando()) {
          const entrega = this.formulario.getRawValue();
          if (!this.estadiaActiva && entrega.modalidad === 'RoomService') {
            this.formulario.controls.modalidad.setValue('Mesa');
            this.aviso = 'La habitación no está disponible. Revise la entrega en mesa antes de confirmar.';
          }
          if (this.todoIncluidoActivo && entrega.codigoDescuento) {
            this.formulario.controls.codigoDescuento.setValue('');
          }
        }
      },
      error: error => {
        this.errorCobertura = mensajeErrorApi(error, 'No pudimos verificar su estadía. Vuelva a consultar para confirmar el pedido.');
      }
    });
  }

  ngOnInit(): void {
    this.consultarCobertura();
    this.cargar();
    this.cargarMesas();
    this.formulario.valueChanges.pipe(takeUntilDestroyed(this.destruir)).subscribe(() => {
      this.carrito.actualizarEntrega(this.formulario.getRawValue());
      this.pedidoConfirmado = null;
    });
  }

  ngAfterViewInit(): void {
    const panel = this.elemento.nativeElement.querySelector('#carrito-panel');
    if (panel) {
      const observador = new IntersectionObserver(entradas => {
        this.carritoVisible.set(entradas.some(entrada => entrada.isIntersecting));
      });
      observador.observe(panel);
      this.destruir.onDestroy(() => observador.disconnect());
    }
  }

  cargar(pagina = 1): void {
    if (this.cargando || !this.conectividad.enLinea()) {
      return;
    }
    this.cargando = true;
    this.errorMenu = '';
    this.menu.listar(pagina).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargando = false)
    ).subscribe({
      next: platillos => {
        this.platillos = platillos;
        this.pagina = pagina;
        this.hayMas = platillos.length === 20;
      },
      error: error => this.errorMenu = mensajeErrorApi(error, 'No pudimos cargar el menú. Intente de nuevo.')
    });
  }

  cargarMesas(): void {
    this.errorMesas = '';
    this.mesasServicio.activas().pipe(takeUntilDestroyed(this.destruir)).subscribe({
      next: mesas => this.mesas = mesas,
      error: error => this.errorMesas = mensajeErrorApi(error, 'No pudimos cargar las mesas.')
    });
  }

  verCarrito(): void {
    document.getElementById('carrito-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  agregar(platillo: IPlatilloMenu): void {
    this.aviso = this.carrito.agregar(platillo) ? `${platillo.nombre} agregado al carrito.` : 'No se pudo agregar. El máximo es de 20 unidades por platillo y 50 platillos distintos.';
    this.pedidoConfirmado = null;
  }

  cambiarCantidad(platilloId: number, evento: Event): void {
    const control = evento.target as HTMLInputElement;
    const cantidad = control.valueAsNumber;
    if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 20) {
      this.errorPedido = 'La cantidad debe ser un número entero entre 1 y 20.';
      const actual = this.carrito.lineas().find(linea => linea.platillo.id === platilloId);
      control.value = String(actual?.cantidad ?? 1);
      return;
    }
    this.errorPedido = '';
    this.carrito.cambiarCantidad(platilloId, cantidad);
  }

  confirmar(): void {
    if (!this.coberturaConsultada || this.carrito.enviando() || !this.conectividad.enLinea() || !this.carrito.lineas().length) {
      return;
    }
    this.formulario.markAllAsTouched();
    this.errorPedido = '';
    if (!this.carrito.resultadoIncierto()) {
      const fechaDeseada = this.formulario.controls.fechaHoraDeseada;
      fechaDeseada.updateValueAndValidity({ emitEvent: false });
      if (fechaDeseada.hasError('fechaInvalida')) {
        this.errorPedido = 'Elija una fecha y hora futuras de Costa Rica o deje el campo vacío para pedir ahora.';
        return;
      }
    }
    if (this.formulario.invalid) {
      this.errorPedido = 'Revise las instrucciones, el descuento y los datos de entrega.';
      return;
    }
    const entrega = this.formulario.getRawValue();
    if (entrega.modalidad === 'Mesa' && !entrega.mesa) {
      this.errorPedido = 'Elija la mesa en la que se encuentra.';
      return;
    }
    if (!this.carrito.resultadoIncierto() && !this.estadiaActiva
        && (entrega.modalidad === 'RoomService' || entrega.cargarAHabitacion)) {
      this.errorPedido = 'Para el servicio o cargo a habitación necesita hacer check-in. Si ya ingresó, actualice la estadía.';
      return;
    }
    this.carrito.confirmar(this.todoIncluidoActivo).pipe(takeUntilDestroyed(this.destruir)).subscribe({
      next: pedido => {
        this.pedidoConfirmado = pedido;
        this.formulario.reset(this.carrito.datosEntrega(), { emitEvent: false });
        this.aviso = '';
      },
      error: error => this.errorPedido = mensajeErrorApi(error, 'No pudimos confirmar el resultado del pedido.')
    });
  }
}
