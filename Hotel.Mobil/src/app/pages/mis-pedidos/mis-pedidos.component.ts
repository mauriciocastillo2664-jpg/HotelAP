import { PagoTarjetaComponent } from '../../components/pago-tarjeta/pago-tarjeta.component';
import { IComprobantePagoSimulado } from '../../models/pago-simulado';
import { DatePipe } from '@angular/common';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Observable, catchError, finalize, forkJoin, map, of, switchMap } from 'rxjs';
import { IFactura, IFacturaDetalle, IPago } from '../../models/finanzas';
import { GRUPOS_PEDIDO, GrupoPedido, compararFechasDesc, grupoPedido, nombresPlatillos, pasosPedido } from '../../models/huesped';
import { IReservacion } from '../../models/reservacion';
import {
  ESTADOS_MODIFICABLES, ESTADO_PEDIDO, IDetallePedido, IHistorialPedido, IPedido, claseEstadoPedido, nombreEstadoPedido,
  nombreModalidad
} from '../../models/restaurante';
import { ColonesPipe } from '../../pipes/colones.pipe';
import { AutenticacionService } from '../../services/autenticacion.service';
import { FinanzasService } from '../../services/finanzas.service';
import { ReservacionService } from '../../services/reservacion.service';
import { IPlatilloMenu, MenuHuespedService } from '../../services/menu-huesped.service';
import { RestauranteService } from '../../services/restaurante.service';
import { mensajeErrorApi } from '../../services/respuesta-api';

/** Paso del seguimiento del pedido, con la hora en que se alcanzó. */
interface IPasoPedido {
  estadoId: number;
  nombre: string;
  fecha: string | null;
  estado: 'hecho' | 'actual' | 'pendiente';
}

interface ILineaPedido {
  detalle: IDetallePedido;
  nombre: string | null;
}

@Component({
  selector: 'app-mis-pedidos',
  standalone: true,
  imports: [DatePipe, ColonesPipe, RouterLink, PagoTarjetaComponent],
  templateUrl: './mis-pedidos.component.html',
  styleUrls: ['../compartido/pantalla.css', './mis-pedidos.component.css']
})
export class MisPedidosComponent implements OnInit {
  private readonly restaurante = inject(RestauranteService);
  private readonly finanzas = inject(FinanzasService);
  private readonly reservacionesServicio = inject(ReservacionService);
  private readonly autenticacion = inject(AutenticacionService);
  private readonly destruir = inject(DestroyRef);

  readonly grupos = GRUPOS_PEDIDO;
  readonly clienteId = this.autenticacion.usuario()?.clienteId ?? null;
  readonly puedeVerReservaciones = this.autenticacion.tienePermiso('Reservaciones.Propias');
  readonly nombreEstado = nombreEstadoPedido;
  readonly claseEstado = claseEstadoPedido;
  readonly nombreModalidad = nombreModalidad;

  pedidos: IPedido[] = [];
  facturas: IFactura[] = [];
  comprobante: IFactura | null = null;
  lineasComprobante: IFacturaDetalle[] = [];
  cargandoComprobante = false;
  errorComprobante = '';

  verComprobante(): void {
    const id = this.pagoPedido?.facturaId ?? (this.seleccionado ? this.facturaPedido(this.seleccionado)?.id : null);
    if (!id || this.cargandoComprobante) {
      return;
    }
    this.cargandoComprobante = true;
    this.errorComprobante = '';
    forkJoin({ factura: this.finanzas.obtenerFactura(id), detalles: this.finanzas.listarDetallesFactura(id) })
      .pipe(takeUntilDestroyed(this.destruir), finalize(() => this.cargandoComprobante = false))
      .subscribe({
        next: datos => {
          this.comprobante = datos.factura;
          this.lineasComprobante = datos.detalles;
        },
        error: error => this.errorComprobante = mensajeErrorApi(error, 'No pudimos consultar el comprobante.')
      });
  }

  reservaciones = new Map<number, IReservacion>();
  grupo: GrupoPedido = 'activos';
  actualizado: Date | null = null;

  seleccionado: IPedido | null = null;
  pagoPedido: IPago | null = null;
  pagando = false;
  lineas: ILineaPedido[] = [];
  pasos: IPasoPedido[] = [];
  fechaCancelacion: string | null = null;
  confirmandoCancelacion = false;

  cargando = false;
  cargandoDetalle = false;
  guardando = false;
  error = '';
  errorLista = '';
  mensaje = '';

  get ocupado(): boolean {
    return this.cargandoMenu || this.cargandoComprobante || this.guardando || this.pagando || this.cargandoDetalle;
  }

  get visibles(): IPedido[] {
    return this.pedidos.filter(pedido => grupoPedido(pedido) === this.grupo);
  }

  get mensajeVacio(): string {
    return this.grupos.find(grupo => grupo.id === this.grupo)?.vacio ?? '';
  }

  private readonly menu = inject(MenuHuespedService);
  opciones: IPlatilloMenu[] = [];
  paginaMenu = 0;
  cargandoMenu = false;
  quitarId: number | null = null;

  get editable(): boolean {
    return this.cancelable && !!this.seleccionado && !this.facturaPedido(this.seleccionado)
      && !this.pagoPedido?.facturaId && !this.confirmandoCancelacion;
  }

  consultarMenu(pagina: number): void {
    if (!this.editable || this.ocupado || pagina < 1) {
      return;
    }
    this.cargandoMenu = true;
    this.error = '';
    this.menu.listar(pagina).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargandoMenu = false)
    ).subscribe({
      next: opciones => {
        this.opciones = opciones;
        this.paginaMenu = pagina;
      },
      error: error => this.error = mensajeErrorApi(error, 'No se pudo cargar el menú.')
    });
  }

  cambiarCantidad(platilloId: number, diferencia: number): void {
    const pedido = this.seleccionado;
    const anterior = this.lineas.find(linea => linea.detalle.platilloId === platilloId)?.detalle.cantidad ?? 0;
    const cantidad = anterior + diferencia;
    if (!pedido || !this.editable || this.ocupado || cantidad < 0 || diferencia === 0
        || (cantidad === 0 && (this.lineas.length < 2 || this.quitarId !== platilloId))) {
      return;
    }

    this.guardando = true;
    this.error = '';
    this.restaurante.cambiarCantidad(pedido.id, platilloId, anterior, cantidad).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.guardando = false)
    ).subscribe({
      next: () => {
        this.guardando = false;
        this.seleccionar(pedido.id);
        this.cargar();
      },
      error: error => {
        this.error = mensajeErrorApi(error, 'No se pudo actualizar el pedido.');
        this.cargar();
      }
    });
  }

  get cancelable(): boolean {
    const pedido = this.seleccionado;
    return !!pedido && (pedido.todoIncluido || (!this.facturaPedido(pedido) && !this.pagoPedido?.facturaId))
      && ESTADOS_MODIFICABLES.includes(pedido.estadoPedidoId);
  }

  get lineasSinNombre(): boolean {
    return this.lineas.some(linea => !linea.nombre);
  }

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    const clienteId = this.clienteId;
    if (clienteId === null || this.cargando) {
      return;
    }
    this.cargando = true;
    this.errorLista = '';
    forkJoin({
      pedidos: this.restaurante.listarPedidosCliente(clienteId),
      facturas: this.finanzas.listarFacturasCliente(clienteId).pipe(catchError(() => of<IFactura[]>([]))),
      reservaciones: this.puedeVerReservaciones
        ? this.reservacionesServicio.listarTodas().pipe(catchError(() => of<IReservacion[]>([])))
        : of<IReservacion[]>([])
    }).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargando = false)
    ).subscribe({
      next: ({ pedidos, facturas, reservaciones }) => {
        const primeraCarga = this.actualizado === null;
        this.pedidos = pedidos.filter(pedido => pedido.clienteId === clienteId)
          .sort((a, b) => compararFechasDesc(a.fechaPedido, b.fechaPedido) || b.id - a.id);
        this.facturas = facturas;
        this.reservaciones = new Map(reservaciones.map(reservacion => [reservacion.id, reservacion]));
        this.actualizado = new Date();
        if (primeraCarga && this.contarGrupo('activos') === 0 && this.pedidos.length > 0) {
          this.grupo = grupoPedido(this.pedidos[0]);
        }
        const abierto = this.seleccionado;
        if (abierto) {
          const actual = this.pedidos.find(pedido => pedido.id === abierto.id);
          if (actual && actual.estadoPedidoId !== abierto.estadoPedidoId) {
            this.seleccionar(actual.id);
          }
        }
      },
      error: error => this.errorLista = mensajeErrorApi(error, 'No se pudieron consultar sus pedidos.')
    });
  }

  elegirGrupo(grupo: GrupoPedido): void {
    this.grupo = grupo;
  }

  contarGrupo(grupo: GrupoPedido): number {
    return this.pedidos.filter(pedido => grupoPedido(pedido) === grupo).length;
  }

  codigoReservacion(pedido: IPedido): string | null {
    return pedido.reservacionId === null ? null : this.reservaciones.get(pedido.reservacionId)?.codigo ?? null;
  }

  facturaPedido(pedido: IPedido): IFactura | null {
    return this.facturas.find(factura => factura.pedidoId === pedido.id) ?? null;
  }

  /** Cómo queda pagado el pedido. */
  textoPago(pedido: IPedido): string {
    if (pedido.estadoPedidoId === ESTADO_PEDIDO.cancelado) {
      return 'Sin cobro';
    }
    if (pedido.todoIncluido) {
      return 'Todo incluido · Sin cargo';
    }
    if (this.facturaPedido(pedido)) {
      return 'Pagado';
    }
    return pedido.cargoAhabitacion ? 'Cargado a su habitación' : 'Pendiente de pago';
  }

  seleccionar(id: number): void {
    if (this.ocupado) {
      return;
    }
    this.error = '';
    this.mensaje = '';
    this.pagoPedido = null;
    this.comprobante = null;
    this.lineasComprobante = [];
    this.errorComprobante = '';
    this.confirmandoCancelacion = false;
    this.paginaMenu = 0;
    this.quitarId = null;
    this.cargandoDetalle = true;
    this.restaurante.obtenerPedido(id).pipe(
      switchMap(pedido => forkJoin({
        pedido: of(pedido),
        pago: pedido.cargoAhabitacion ? of(null) : this.finanzas.obtenerPagoPedido(id).pipe(catchError(() => of(null))),
        detalles: this.restaurante.listarDetalles(id),
        historial: this.restaurante.listarHistorial(id).pipe(catchError(() => of<IHistorialPedido[]>([])))
      })),
      switchMap(datos => this.cargarNombres(datos.pedido, datos.detalles).pipe(map(nombres => ({ ...datos, nombres })))),
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargandoDetalle = false)
    ).subscribe({
      next: ({ pedido, pago, detalles, historial, nombres }) => {
        this.pagoPedido = pago;
        this.mostrarDetalle(pedido, detalles, historial, nombres);
        setTimeout(() => document.getElementById('pedido-titulo')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      },
      error: error => this.error = mensajeErrorApi(error, 'No se pudo consultar el pedido.')
    });
  }

  cerrarDetalle(): void {
    if (this.guardando || this.pagando) {
      return;
    }
    this.pagoPedido = null;
    this.comprobante = null;
    this.lineasComprobante = [];
    this.seleccionado = null;
    this.lineas = [];
    this.pasos = [];
    this.confirmandoCancelacion = false;
    this.error = '';
    this.mensaje = '';
  }

  get saldoPedido(): number {
    const pago = this.pagoPedido;
    return pago ? Math.max(0, pago.saldo ?? pago.montoTotal - pago.totalAbonado) : 0;
  }

  pagoRegistrado(comprobante: IComprobantePagoSimulado): void {
    this.pagando = false;
    if (comprobante.pedidoId) {
      this.seleccionar(comprobante.pedidoId);
      this.cargar();
      this.mensaje = 'Su pago quedó registrado y la factura está disponible.';
    }
  }

  actualizarCuenta(): void {
    if (this.seleccionado) {
      this.seleccionar(this.seleccionado.id);
    }
  }

  pedirCancelacion(): void {
    if (this.cancelable && !this.ocupado) {
      this.error = '';
      this.confirmandoCancelacion = true;
    }
  }

  volver(): void {
    if (!this.guardando) {
      this.confirmandoCancelacion = false;
    }
  }

  cancelar(): void {
    const pedido = this.seleccionado;
    if (!pedido || !this.cancelable || this.ocupado) {
      return;
    }
    this.guardando = true;
    this.error = '';
    this.restaurante.cambiarEstado(pedido.id, ESTADO_PEDIDO.cancelado).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.guardando = false)
    ).subscribe({
      next: () => {
        this.guardando = false;
        this.confirmandoCancelacion = false;
        this.grupo = 'cancelados';
        this.seleccionar(pedido.id);
        this.mensaje = `Su pedido #${pedido.id} quedó cancelado.`;
        this.pedidos = this.pedidos.map(fila => fila.id === pedido.id ? { ...fila, estadoPedidoId: ESTADO_PEDIDO.cancelado } : fila);
      },
      error: error => {
        const estado = (error as { status?: number } | null)?.status;
        const mensaje = mensajeErrorApi(error, 'No se pudo cancelar el pedido.');
        this.error = estado === 403 || estado === 409 || estado === 422 || mensaje.startsWith('La operación no cumple')
          ? 'La cocina ya empezó a preparar su pedido, así que no se puede cancelar. Comuníquese con el restaurante.'
          : mensaje;
        this.confirmandoCancelacion = false;
        this.cargar();
      }
    });
  }

  private mostrarDetalle(pedido: IPedido, detalles: IDetallePedido[], historial: IHistorialPedido[], nombres: Map<number, string>): void {
    this.seleccionado = pedido;
    this.lineas = detalles.map(detalle => ({ detalle, nombre: detalle.nombrePlatillo || nombres.get(detalle.id) || null }));
    const fechas = new Map<number, string>();
    for (const registro of historial) {
      // Se guarda la primera vez que el pedido llegó a cada estado.
      if (!fechas.has(registro.estadoPedidoId)) {
        fechas.set(registro.estadoPedidoId, registro.fecha);
      }
    }
    if (!fechas.has(ESTADO_PEDIDO.pendiente)) {
      fechas.set(ESTADO_PEDIDO.pendiente, pedido.fechaPedido);
    }
    this.fechaCancelacion = fechas.get(ESTADO_PEDIDO.cancelado) ?? null;
    const pasos = pasosPedido(pedido);
    const actual = pasos.indexOf(pedido.estadoPedidoId);
    // En un pedido cancelado se marcan como hechos los pasos que alcanzó antes de cancelarse.
    const alcanzado = actual >= 0 ? actual : Math.max(...pasos.map((paso, indice) => fechas.has(paso) ? indice : 0));
    const cancelado = actual < 0;
    this.pasos = pasos.map((estadoId, indice) => ({
      estadoId,
      nombre: nombreEstadoPedido(estadoId),
      fecha: indice <= alcanzado ? fechas.get(estadoId) ?? null : null,
      estado: indice > alcanzado ? 'pendiente'
        : indice < alcanzado || cancelado || estadoId === ESTADO_PEDIDO.entregado ? 'hecho' : 'actual'
    }));
    this.pedidos = this.pedidos.map(fila => fila.id === pedido.id ? pedido : fila);
  }

  /** Busca los nombres de los platillos en la factura del pedido o en la de la estadía. */
  private cargarNombres(pedido: IPedido, detalles: IDetallePedido[]): Observable<Map<number, string>> {
    if (detalles.every(detalle => !!detalle.nombrePlatillo)) {
      return of(new Map<number, string>());
    }
    const propia = this.facturaPedido(pedido);
    const estadia = pedido.reservacionId === null ? null
      : this.facturas.find(factura => factura.reservacionId === pedido.reservacionId && factura.pedidoId === null) ?? null;
    const factura = propia ?? estadia;
    if (!factura) {
      return of(new Map());
    }
    return this.finanzas.listarDetallesFactura(factura.id).pipe(
      map(lineas => nombresPlatillos(pedido.id, detalles, lineas, factura === propia)),
      catchError(() => of(new Map<number, string>()))
    );
  }

  protected readonly ESTADO_PEDIDO = ESTADO_PEDIDO;
}
