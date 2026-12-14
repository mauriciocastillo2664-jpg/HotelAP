import { DatePipe } from '@angular/common';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  EMPTY, Observable, catchError, expand, filter, finalize, forkJoin, interval, map, of, reduce, switchMap
} from 'rxjs';
import { ICliente } from '../../modelo/cliente';
import { IFactura, IPago, METODOS_PAGO } from '../../modelo/finanzas';
import {
  ESTADO_PEDIDO, ESTADOS_MODIFICABLES, IDetallePedido, IHistorialPedido, IPedido, IPlatillo,
  accionSiguienteEstado, claseEstadoPedido, nombreEstadoPedido, nombreModalidad, siguienteEstadoPedido
} from '../../modelo/restaurante';
import { ColonesPipe } from '../../pipes/colones.pipe';
import { AutenticacionService } from '../../services/autenticacion.service';
import { ClienteService } from '../../services/cliente.service';
import { FinanzasService } from '../../services/finanzas.service';
import { HabitacionService } from '../../services/habitacion.service';
import { RestauranteService } from '../../services/restaurante.service';
import { mensajeErrorApi } from '../../services/respuesta-api';

const LOTE = 10;
// en milisegundos
const REFRESCO = 60_000;

export type VistaPedidos = 'activos' | 'entregados' | 'cancelados' | 'todos';

export interface IColumnaCocina {
  titulo: string;
  estados: readonly number[];
}

export const COLUMNAS_COCINA: readonly IColumnaCocina[] = [
  { titulo: 'Por preparar', estados: [ESTADO_PEDIDO.pendiente, ESTADO_PEDIDO.confirmado] },
  { titulo: 'En preparación', estados: [ESTADO_PEDIDO.enPreparacion] },
  { titulo: 'Listos', estados: [ESTADO_PEDIDO.listo] },
  { titulo: 'En camino', estados: [ESTADO_PEDIDO.enCamino] }
];

const ESTADOS_ACTIVOS: readonly number[] = [1, 2, 3, 4, 5];

@Component({
  selector: 'app-pedidos',
  standalone: true,
  imports: [ReactiveFormsModule, DatePipe, ColonesPipe, RouterLink],
  templateUrl: './pedidos.component.html',
  styleUrls: ['../compartido/pantalla.css', './pedidos.component.css']
})
export class PedidosComponent implements OnInit {
  private readonly restaurante = inject(RestauranteService);
  private readonly finanzas = inject(FinanzasService);
  private readonly clientesServicio = inject(ClienteService);
  private readonly habitacionesServicio = inject(HabitacionService);
  private readonly autenticacion = inject(AutenticacionService);
  private readonly constructorFormulario = inject(FormBuilder);
  private readonly destruir = inject(DestroyRef);

  reloj: () => Date = () => new Date();

  readonly columnas = COLUMNAS_COCINA;
  readonly metodos = METODOS_PAGO;
  readonly puedeCrear = this.autenticacion.tienePermiso('Pedidos.Crear');
  readonly puedeCobrar = this.autenticacion.tienePermiso('Pagos.Registrar');
  readonly puedeVerPagos = this.autenticacion.tienePermiso('Pagos.Leer');
  readonly puedeVerClientes = this.autenticacion.tienePermiso('Clientes.Leer');

  readonly filtro = this.constructorFormulario.nonNullable.control('');
  readonly formularioBusqueda = this.constructorFormulario.group({
    numero: this.constructorFormulario.control<number | null>(null, [Validators.required, Validators.min(1)])
  });
  readonly formularioPago = this.constructorFormulario.group({
    metodoPagoId: this.constructorFormulario.nonNullable.control(1),
    referencia: this.constructorFormulario.nonNullable.control('', Validators.maxLength(100)),
    ultimosDigitos: this.constructorFormulario.nonNullable.control('', Validators.pattern(/^(\d{4})?$/))
  });

  pedidos: IPedido[] = [];
  detalles = new Map<number, IDetallePedido[]>();
  platillos = new Map<number, IPlatillo>();
  clientes = new Map<number, ICliente | null>();
  habitaciones = new Map<number, string | null>();
  vista: VistaPedidos = 'activos';

  seleccionado: IPedido | null = null;
  historial: IHistorialPedido[] = [];
  pago: IPago | null = null;
  factura: IFactura | null = null;
  cancelando: IPedido | null = null;

  cargando = false;
  cargandoDetalle = false;
  avanzandoId: number | null = null;
  cobrando = false;
  ultimaActualizacion: Date | null = null;
  errorLista = '';
  error = '';
  errorDetalle = '';
  mensaje = '';

  get activos(): IPedido[] {
    return this.pedidos.filter(pedido => ESTADOS_ACTIVOS.includes(pedido.estadoPedidoId));
  }

  get listado(): IPedido[] {
    const texto = this.filtro.value.trim().toLowerCase();
    return this.pedidos
      .filter(pedido => {
        switch (this.vista) {
          case 'activos': return ESTADOS_ACTIVOS.includes(pedido.estadoPedidoId);
          case 'entregados': return pedido.estadoPedidoId === ESTADO_PEDIDO.entregado;
          case 'cancelados': return pedido.estadoPedidoId === ESTADO_PEDIDO.cancelado;
          default: return true;
        }
      })
      .filter(pedido => !texto || String(pedido.id).includes(texto.replace('#', ''))
        || this.nombreCliente(pedido.clienteId).toLowerCase().includes(texto)
        || (this.habitacion(pedido) ?? '').toLowerCase().includes(texto))
      .sort((a, b) => b.id - a.id);
  }

  get metodoPago() {
    return METODOS_PAGO.find(metodo => metodo.id === this.formularioPago.controls.metodoPagoId.value) ?? METODOS_PAGO[0];
  }

  get referenciaInvalida(): boolean {
    const campo = this.formularioPago.controls.referencia;
    return campo.touched && (campo.invalid || (this.metodoPago.requiereReferencia && !campo.value.trim()));
  }

  // se cobra aquí si no se cargó a la habitación, no está cancelado y no tiene factura
  get cobrable(): boolean {
    const pedido = this.seleccionado;
    return !!pedido && this.puedeCobrar && !pedido.cargoAhabitacion && pedido.estadoPedidoId !== ESTADO_PEDIDO.cancelado
      && pedido.total > 0 && !this.factura && !this.pago?.facturaId;
  }

  ngOnInit(): void {
    this.cargar();
    interval(REFRESCO).pipe(
      filter(() => !this.cargando && this.avanzandoId === null && !this.cobrando && document.visibilityState === 'visible'),
      takeUntilDestroyed(this.destruir)
    ).subscribe(() => this.cargar(true));
    this.formularioPago.controls.metodoPagoId.valueChanges.pipe(takeUntilDestroyed(this.destruir)).subscribe(() => {
      if (!this.metodoPago.requiereReferencia) {
        this.formularioPago.controls.referencia.setValue('');
      }
      if (!this.metodoPago.pideDigitos) {
        this.formularioPago.controls.ultimosDigitos.setValue('');
      }
    });
  }

  // la api no tiene listado general de pedidos y cocina no puede ver clientes;
  // como los números son consecutivos se buscan desde el último conocido hasta un lote vacío
  cargar(silencioso = false): void {
    if (this.cargando) {
      return;
    }
    this.cargando = true;
    if (!silencioso) {
      this.errorLista = '';
    }
    const ultimoConocido = this.pedidos.reduce((maximo, pedido) => Math.max(maximo, pedido.id), 0);
    const activos = this.pedidos.filter(pedido => ESTADOS_ACTIVOS.includes(pedido.estadoPedidoId)).map(pedido => pedido.id);
    forkJoin({
      actualizados: this.consultarVarios(activos),
      nuevos: this.buscarNuevos(ultimoConocido + 1),
      platillos: this.platillos.size ? of(null) : this.restaurante.listarPlatillos().pipe(catchError(() => of([] as IPlatillo[])))
    }).pipe(
      switchMap(({ actualizados, nuevos, platillos }) => {
        if (platillos) {
          this.platillos = new Map(platillos.map(platillo => [platillo.id, platillo]));
        }
        this.fusionar([...actualizados, ...nuevos]);
        return this.completarDatos();
      }),
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargando = false)
    ).subscribe({
      next: () => {
        this.ultimaActualizacion = this.reloj();
        if (this.seleccionado) {
          this.seleccionado = this.pedidos.find(pedido => pedido.id === this.seleccionado?.id) ?? this.seleccionado;
        }
      },
      error: error => {
        if (!silencioso) {
          this.errorLista = mensajeErrorApi(error, 'No se pudieron consultar los pedidos.');
        }
      }
    });
  }

  buscarNumero(): void {
    const numero = this.formularioBusqueda.controls.numero.value;
    this.formularioBusqueda.markAllAsTouched();
    this.error = '';
    if (!numero || this.formularioBusqueda.invalid) {
      return;
    }
    const conocido = this.pedidos.find(pedido => pedido.id === numero);
    if (conocido) {
      this.verDetalle(conocido);
      return;
    }
    this.restaurante.obtenerPedido(numero).pipe(
      switchMap(pedido => {
        this.fusionar([pedido]);
        return this.completarDatos().pipe(map(() => pedido));
      }),
      takeUntilDestroyed(this.destruir)
    ).subscribe({
      next: pedido => this.verDetalle(pedido),
      error: error => this.error = (error as { status?: number } | null)?.status === 404
        ? `No existe el pedido #${numero}.`
        : mensajeErrorApi(error, 'No se pudo consultar el pedido.')
    });
  }

  cambiarVista(vista: VistaPedidos): void {
    this.vista = vista;
  }

  contar(vista: VistaPedidos): number {
    switch (vista) {
      case 'activos': return this.activos.length;
      case 'entregados': return this.pedidos.filter(pedido => pedido.estadoPedidoId === ESTADO_PEDIDO.entregado).length;
      case 'cancelados': return this.pedidos.filter(pedido => pedido.estadoPedidoId === ESTADO_PEDIDO.cancelado).length;
      default: return this.pedidos.length;
    }
  }

  pedidosDe(columna: IColumnaCocina): IPedido[] {
    // lo más viejo primero
    return this.listado.filter(pedido => columna.estados.includes(pedido.estadoPedidoId)).sort((a, b) => a.id - b.id);
  }

  siguiente(pedido: IPedido): number | null {
    return siguienteEstadoPedido(pedido);
  }

  textoAccion(pedido: IPedido): string {
    const siguiente = this.siguiente(pedido);
    return siguiente === null ? '' : accionSiguienteEstado(siguiente);
  }

  avanzar(pedido: IPedido): void {
    const nuevo = this.siguiente(pedido);
    if (nuevo === null || this.avanzandoId !== null) {
      return;
    }
    this.cambiarEstado(pedido, nuevo, `El pedido #${pedido.id} pasó a ${nombreEstadoPedido(nuevo)}.`);
  }

  prepararCancelacion(pedido: IPedido): void {
    if (ESTADOS_MODIFICABLES.includes(pedido.estadoPedidoId)) {
      this.error = '';
      this.mensaje = '';
      this.cancelando = pedido;
    }
  }

  confirmarCancelacion(): void {
    const pedido = this.cancelando;
    if (pedido) {
      this.cambiarEstado(pedido, ESTADO_PEDIDO.cancelado, `Se canceló el pedido #${pedido.id}.`);
    }
  }

  quitarId: number | null = null;
  readonly puedeEditar = this.puedeCrear || this.autenticacion.tienePermiso('Pedidos.Gestionar');

  get editable(): boolean {
    return !!this.seleccionado && this.puedeEditar && !this.cargandoDetalle && !this.cobrando
      && !this.factura && !this.pago?.facturaId && ESTADOS_MODIFICABLES.includes(this.seleccionado.estadoPedidoId);
  }

  get opcionesMenu(): IPlatillo[] {
    return [...this.platillos.values()].filter(platillo => platillo.activo && platillo.disponible);
  }

  cambiarCantidad(platilloId: number, diferencia: number): void {
    const pedido = this.seleccionado;
    if (!pedido || !this.editable || this.avanzandoId !== null || !platilloId) {
      return;
    }

    const lineas = this.lineas(pedido);
    const anterior = lineas.find(linea => linea.platilloId === platilloId)?.cantidad ?? 0;
    const cantidad = anterior + diferencia;
    if (cantidad < 0 || (cantidad === 0 && (lineas.length < 2 || this.quitarId !== platilloId))) {
      return;
    }

    this.avanzandoId = pedido.id;
    this.errorDetalle = '';
    this.restaurante.cambiarCantidad(pedido.id, platilloId, anterior, cantidad).pipe(
      switchMap(() => this.restaurante.obtenerPedido(pedido.id)),
      takeUntilDestroyed(this.destruir),
      finalize(() => this.avanzandoId = null)
    ).subscribe({
      next: actualizado => {
        this.fusionar([actualizado]);
        if (this.seleccionado?.id === actualizado.id) {
          this.verDetalle(actualizado);
        }
      },
      error: error => {
        if (this.seleccionado?.id === pedido.id) {
          this.errorDetalle = mensajeErrorApi(error, 'Volvé a consultar el pedido antes de modificarlo.');
        }
      }
    });
  }

  verDetalle(pedido: IPedido): void {
    this.quitarId = null;
    this.seleccionado = pedido;
    this.historial = [];
    this.pago = null;
    this.factura = null;
    this.errorDetalle = '';
    this.formularioPago.reset({ metodoPagoId: 1, referencia: '', ultimosDigitos: '' });
    this.cargandoDetalle = true;
    forkJoin({
      historial: this.restaurante.listarHistorial(pedido.id).pipe(catchError(() => of([] as IHistorialPedido[]))),
      detalles: this.restaurante.listarDetalles(pedido.id),
      pago: this.puedeVerPagos && !pedido.cargoAhabitacion
        ? this.finanzas.listarPagosCliente(pedido.clienteId).pipe(
          map(pagos => pagos.find(pago => pago.pedidoId === pedido.id) ?? null),
          catchError(() => of(null)))
        : of(null)
    }).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargandoDetalle = false)
    ).subscribe({
      next: ({ historial, detalles, pago }) => {
        this.historial = [...historial].sort((a, b) => a.fecha.localeCompare(b.fecha) || a.id - b.id);
        this.detalles.set(pedido.id, detalles);
        this.pago = pago;
        setTimeout(() => document.getElementById('pedido-detalle-titulo')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      },
      error: error => this.errorDetalle = mensajeErrorApi(error, 'No se pudo consultar el detalle del pedido.')
    });
  }

  cerrarDetalle(): void {
    if (!this.cobrando) {
      this.seleccionado = null;
    }
  }

  cobrar(): void {
    const pedido = this.seleccionado;
    if (!pedido || this.cobrando || !this.cobrable) {
      return;
    }
    this.formularioPago.markAllAsTouched();
    this.errorDetalle = '';
    if (this.formularioPago.invalid || this.referenciaInvalida) {
      this.errorDetalle = 'Revise los datos del pago.';
      return;
    }
    const valores = this.formularioPago.getRawValue();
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
        this.factura = factura;
        this.mensaje = `Se cobró el pedido #${pedido.id}: factura ${factura.numeroFactura}.`;
      },
      error: error => {
        const estado = (error as { status?: number } | null)?.status;
        const mensaje = mensajeErrorApi(error, 'No se pudo cobrar el pedido.');
        this.errorDetalle = estado === 409
          ? 'El pedido ya fue pagado o ya existe un pago con esa referencia.'
          : mensaje.startsWith('La operación no cumple') ? 'No se pudo cobrar el pedido. Revise el método de pago y la referencia.' : mensaje;
      }
    });
  }

  lineas(pedido: IPedido): IDetallePedido[] {
    return this.detalles.get(pedido.id) ?? [];
  }

  nombrePlatillo(id: number): string {
    return this.platillos.get(id)?.nombre ?? `Platillo #${id}`;
  }

  nombreCliente(id: number): string {
    const cliente = this.clientes.get(id);
    if (cliente) {
      return `${cliente.nombres} ${cliente.apellidos}`;
    }
    return this.pedidos.find(pedido => pedido.clienteId === id && pedido.clienteNombre)?.clienteNombre ?? `Cliente #${id}`;
  }

  habitacion(pedido: IPedido): string | null {
    if (!pedido.habitacionId) {
      return null;
    }
    return this.habitaciones.get(pedido.habitacionId) ?? `#${pedido.habitacionId}`;
  }

  destino(pedido: IPedido): string {
    const habitacion = this.habitacion(pedido);
    return pedido.modalidad === 'RoomService' && habitacion
      ? `Room service · Hab. ${habitacion}`
      : nombreModalidad(pedido.modalidad);
  }

  nombreEstado(id: number): string {
    return nombreEstadoPedido(id);
  }

  claseEstado(id: number): string {
    return claseEstadoPedido(id);
  }

  minutos(pedido: IPedido): number {
    return Math.max(0, Math.floor((this.reloj().getTime() - new Date(pedido.fechaPedido).getTime()) / 60000));
  }

  textoEspera(pedido: IPedido): string {
    const minutos = this.minutos(pedido);
    if (minutos < 1) {
      return 'Recién';
    }
    if (minutos < 60) {
      return `Hace ${minutos} min`;
    }
    const horas = Math.floor(minutos / 60);
    return `Hace ${horas} h ${minutos % 60} min`;
  }

  // demorado = más del doble del tiempo del platillo más lento
  demorado(pedido: IPedido): boolean {
    if (!ESTADOS_ACTIVOS.includes(pedido.estadoPedidoId) || pedido.fechaHoraDeseada) {
      return false;
    }
    const lento = this.lineas(pedido).reduce((maximo, linea) => Math.max(maximo, this.platillos.get(linea.platilloId)?.tiempoPreparacion ?? 0), 0);
    return lento > 0 && this.minutos(pedido) > lento * 2;
  }

  modificable(pedido: IPedido): boolean {
    return ESTADOS_MODIFICABLES.includes(pedido.estadoPedidoId);
  }

  private cambiarEstado(pedido: IPedido, nuevo: number, exito: string): void {
    this.avanzandoId = pedido.id;
    this.error = '';
    this.mensaje = '';
    this.restaurante.cambiarEstado(pedido.id, nuevo).pipe(
      switchMap(() => this.restaurante.obtenerPedido(pedido.id)),
      takeUntilDestroyed(this.destruir),
      finalize(() => this.avanzandoId = null)
    ).subscribe({
      next: actualizado => {
        this.fusionar([actualizado]);
        this.cancelando = null;
        this.mensaje = exito;
        if (this.seleccionado?.id === actualizado.id) {
          this.verDetalle(actualizado);
        }
      },
      error: error => {
        const mensaje = mensajeErrorApi(error, 'No se pudo cambiar el estado del pedido.');
        this.error = mensaje.startsWith('La operación no cumple')
          ? `No se pudo cambiar el pedido #${pedido.id}: otra persona ya lo actualizó o el pedido no tiene platillos. Actualice el tablero.`
          : mensaje;
      }
    });
  }

  private consultarVarios(ids: number[]): Observable<IPedido[]> {
    if (ids.length === 0) {
      return of([]);
    }
    return forkJoin(ids.map(id => this.restaurante.obtenerPedido(id).pipe(catchError(() => of(null))))).pipe(
      map(pedidos => pedidos.filter((pedido): pedido is IPedido => pedido !== null))
    );
  }

  private buscarNuevos(desde: number): Observable<IPedido[]> {
    const lote = (inicio: number) => this.consultarVarios(Array.from({ length: LOTE }, (_, indice) => inicio + indice))
      .pipe(map(pedidos => ({ inicio, pedidos })));
    return lote(desde).pipe(
      expand(resultado => resultado.pedidos.length > 0 ? lote(resultado.inicio + LOTE) : EMPTY),
      reduce((todos, resultado) => todos.concat(resultado.pedidos), [] as IPedido[])
    );
  }

  private fusionar(pedidos: IPedido[]): void {
    const porId = new Map(this.pedidos.map(pedido => [pedido.id, pedido]));
    pedidos.forEach(pedido => porId.set(pedido.id, pedido));
    this.pedidos = [...porId.values()];
  }

  private completarDatos(): Observable<void> {
    const activos = this.activos;
    const clientes = [...new Set(this.pedidos.map(pedido => pedido.clienteId))].filter(id => !this.clientes.has(id));
    const habitaciones = [...new Set(this.pedidos.map(pedido => pedido.habitacionId).filter((id): id is number => !!id))]
      .filter(id => !this.habitaciones.has(id));
    return forkJoin({
      detalles: activos.length
        ? forkJoin(activos.map(pedido => this.restaurante.listarDetalles(pedido.id).pipe(catchError(() => of(null)))))
        : of([] as (IDetallePedido[] | null)[]),
      clientes: this.puedeVerClientes && clientes.length
        ? forkJoin(clientes.map(id => this.clientesServicio.obtener(id).pipe(catchError(() => of(null)))))
        : of([] as (ICliente | null)[]),
      habitaciones: habitaciones.length
        ? forkJoin(habitaciones.map(id => this.habitacionesServicio.obtener(id).pipe(
          map(habitacion => habitacion.numero), catchError(() => of(null)))))
        : of([] as (string | null)[])
    }).pipe(map(datos => {
      activos.forEach((pedido, indice) => {
        const lineas = datos.detalles[indice];
        if (lineas) {
          this.detalles.set(pedido.id, lineas);
        }
      });
      if (this.puedeVerClientes) {
        clientes.forEach((id, indice) => this.clientes.set(id, datos.clientes[indice] ?? null));
      }
      habitaciones.forEach((id, indice) => this.habitaciones.set(id, datos.habitaciones[indice] ?? null));
    }));
  }
}
