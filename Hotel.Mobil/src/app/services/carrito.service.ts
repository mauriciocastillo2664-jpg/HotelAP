import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { Observable, catchError, defer, finalize, map, tap, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import { IRespuesta } from '../models/autenticacion';
import { IDatosEntrega, IPedidoCarrito } from '../models/carrito';
import { IPedido } from '../models/restaurante';
import { AutenticacionService } from './autenticacion.service';
import { ConectividadService } from './conectividad.service';
import { IPlatilloMenu } from './menu-huesped.service';
import { extraerDatos } from './respuesta-api';

export interface ILineaCarrito {
  platillo: IPlatilloMenu;
  cantidad: number;
}

const ENTREGA_INICIAL: IDatosEntrega = {
  modalidad: 'Mesa', cargarAHabitacion: false, fechaHoraDeseada: '', instrucciones: '', codigoDescuento: '', mesa: ''
};

// la tabla de pedidos no tiene columna de mesa; va al inicio de las instrucciones para cocina y caja
export function instruccionesConMesa(datos: IDatosEntrega): string | null {
  const instrucciones = datos.instrucciones.trim();
  const mesa = datos.modalidad === 'Mesa' ? datos.mesa.trim() : '';
  if (!mesa) {
    return instrucciones || null;
  }
  return instrucciones ? `Mesa: ${mesa}. ${instrucciones}` : `Mesa: ${mesa}`;
}

@Injectable({ providedIn: 'root' })
export class CarritoService {
  private readonly http = inject(HttpClient);
  private readonly autenticacion = inject(AutenticacionService);
  private readonly conectividad = inject(ConectividadService);
  private readonly contenido = signal<ILineaCarrito[]>([]);
  private readonly entrega = signal<IDatosEntrega>({ ...ENTREGA_INICIAL });
  private propietario: number | null = null;
  private esperarTodoIncluido = false;
  private solicitudId = crypto.randomUUID();

  readonly lineas = this.contenido.asReadonly();
  readonly datosEntrega = this.entrega.asReadonly();
  readonly enviando = signal(false);
  readonly resultadoIncierto = signal(false);
  readonly cantidad = computed(() => this.lineas().reduce((total, linea) => total + linea.cantidad, 0));
  readonly subtotalEstimado = computed(() => this.lineas().reduce((total, linea) => total + linea.platillo.precio * linea.cantidad, 0));
  readonly bloqueado = computed(() => this.enviando() || this.resultadoIncierto());

  constructor() {
    effect(() => {
      const usuarioId = this.autenticacion.usuario()?.id ?? null;
      if (usuarioId !== this.propietario) {
        this.propietario = usuarioId;
        this.limpiar();
        this.enviando.set(false);
      }
    });
  }

  agregar(platillo: IPlatilloMenu): boolean {
    if (this.bloqueado()) {
      return false;
    }
    const actual = this.lineas().find(linea => linea.platillo.id === platillo.id);
    if ((actual?.cantidad ?? 0) >= 20 || (!actual && this.lineas().length >= 50)) {
      return false;
    }
    this.contenido.update(lineas => actual
      ? lineas.map(linea => linea.platillo.id === platillo.id ? { platillo, cantidad: linea.cantidad + 1 } : linea)
      : [...lineas, { platillo, cantidad: 1 }]);
    this.solicitudId = crypto.randomUUID();
    return true;
  }

  cambiarCantidad(platilloId: number, cantidad: number): void {
    if (this.bloqueado() || !Number.isInteger(cantidad) || cantidad < 1 || cantidad > 20) {
      return;
    }
    this.contenido.update(lineas => lineas.map(linea => linea.platillo.id === platilloId ? { ...linea, cantidad } : linea));
    this.solicitudId = crypto.randomUUID();
  }

  quitar(platilloId: number): void {
    if (!this.bloqueado()) {
      this.contenido.update(lineas => lineas.filter(linea => linea.platillo.id !== platilloId));
      this.solicitudId = crypto.randomUUID();
    }
  }

  actualizarEntrega(datos: IDatosEntrega): void {
    if (!this.bloqueado()) {
      this.entrega.set({ ...datos });
      this.solicitudId = crypto.randomUUID();
    }
  }

  confirmar(esperarTodoIncluido = false): Observable<IPedido> {
    return defer(() => {
      if (this.enviando() || !this.conectividad.enLinea() || !this.lineas().length) {
        return throwError(() => new Error('Revise la conexión y el contenido del carrito.'));
      }
      const propietario = this.autenticacion.usuario()?.id;
      if (!propietario || !this.autenticacion.usuario()?.clienteId) {
        return throwError(() => new Error('Ingrese con su cuenta de cliente.'));
      }
      if (!this.resultadoIncierto()) {
        this.esperarTodoIncluido = esperarTodoIncluido;
      }
      const datos = this.entrega();
      const solicitud: IPedidoCarrito = {
        solicitudId: this.solicitudId,
        esperarTodoIncluido: this.esperarTodoIncluido,
        modalidad: datos.modalidad,
        cargarAHabitacion: datos.cargarAHabitacion,
        // La hora elegida corresponde al hotel en Costa Rica, no a la zona del dispositivo.
        fechaHoraDeseada: datos.fechaHoraDeseada ? `${datos.fechaHoraDeseada}:00-06:00` : null,
        instrucciones: instruccionesConMesa(datos),
        codigoDescuento: datos.codigoDescuento.trim().toUpperCase() || null,
        platillos: this.lineas().map(linea => ({ platilloId: linea.platillo.id, cantidad: linea.cantidad }))
      };
      let huboRespuesta = false;
      this.enviando.set(true);
      return this.http.post<IRespuesta<IPedido>>(`${environment.apiUrl}/PedidoHuesped`, solicitud).pipe(
        map(respuesta => extraerDatos(respuesta)),
        tap(() => {
          huboRespuesta = true;
          if (this.autenticacion.usuario()?.id === propietario) {
            this.limpiar();
          }
        }),
        catchError(error => {
          huboRespuesta = true;
          if (this.autenticacion.usuario()?.id === propietario) {
            this.resultadoIncierto.set(!(error instanceof HttpErrorResponse) || error.status !== 400);
          }
          return throwError(() => error);
        }),
        finalize(() => {
          if (this.autenticacion.usuario()?.id === propietario) {
            this.enviando.set(false);
            if (!huboRespuesta) {
              // Si se abandonó la pantalla o se perdió la respuesta, conservar la misma confirmación.
              this.resultadoIncierto.set(true);
            }
          }
        })
      );
    });
  }

  private limpiar(): void {
    this.esperarTodoIncluido = false;
    this.contenido.set([]);
    this.entrega.set({ ...ENTREGA_INICIAL });
    this.resultadoIncierto.set(false);
    this.solicitudId = crypto.randomUUID();
  }
}
