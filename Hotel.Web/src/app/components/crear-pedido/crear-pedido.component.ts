import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  Observable, catchError, concatMap, defaultIfEmpty, finalize, forkJoin, from, last, map, of, switchMap, tap
} from 'rxjs';
import { ICliente } from '../../modelo/cliente';
import { PORCENTAJE_IVA } from '../../modelo/estadia';
import { IFactura, METODOS_PAGO } from '../../modelo/finanzas';
import { ESTADO_RESERVACION } from '../../modelo/reservacion';
import {
  ESTADO_PEDIDO, ICategoriaPlatillo, IDetallePedido, IPedido, IPlatillo, MODALIDADES, ModalidadPedido,
  PORCENTAJE_ROOM_SERVICE, claseEstadoPedido, estimarTotales, nombreEstadoPedido, nombreModalidad
} from '../../modelo/restaurante';
import { ColonesPipe } from '../../pipes/colones.pipe';
import { RutaImagenPipe } from '../../pipes/ruta-imagen.pipe';
import { AutenticacionService } from '../../services/autenticacion.service';
import { ClienteService } from '../../services/cliente.service';
import { HabitacionService } from '../../services/habitacion.service';
import { ReservacionService } from '../../services/reservacion.service';
import { RestauranteService } from '../../services/restaurante.service';
import { mensajeErrorApi } from '../../services/respuesta-api';

export interface IHuespedEnCasa {
  cliente: ICliente | null;
  clienteId: number;
  reservacionId: number;
  codigo: string;
  habitacion: string | null;
}

export interface ILineaCarrito {
  platillo: IPlatillo;
  cantidad: number;
}

const MAX_CANTIDAD = 50;

function fechaFutura(control: AbstractControl<string>): ValidationErrors | null {
  if (!control.value) {
    return null;
  }
  const fecha = new Date(control.value);
  return Number.isNaN(fecha.getTime()) || fecha.getTime() <= Date.now() ? { pasada: true } : null;
}

@Component({
  selector: 'app-crear-pedido',
  standalone: true,
  imports: [ReactiveFormsModule, ColonesPipe, RouterLink, RutaImagenPipe],
  templateUrl: './crear-pedido.component.html',
  styleUrls: ['../compartido/pantalla.css', './crear-pedido.component.css']
})
export class CrearPedidoComponent implements OnInit {
  private readonly restaurante = inject(RestauranteService);
  private readonly clientesServicio = inject(ClienteService);
  private readonly reservacionesServicio = inject(ReservacionService);
  private readonly habitacionesServicio = inject(HabitacionService);
  private readonly autenticacion = inject(AutenticacionService);
  private readonly constructorFormulario = inject(FormBuilder);
  private readonly destruir = inject(DestroyRef);

  readonly modalidades = MODALIDADES;
  readonly metodos = METODOS_PAGO;
  readonly porcentajeRoomService = PORCENTAJE_ROOM_SERVICE;
  readonly maxCantidad = MAX_CANTIDAD;
  readonly puedeBuscarClientes = this.autenticacion.tienePermiso('Clientes.Leer');
  readonly puedeVerReservaciones = this.autenticacion.tienePermiso('Reservaciones.Leer');
  readonly puedeCobrar = this.autenticacion.tienePermiso('Pagos.Registrar');
  readonly puedeVerFacturas = this.autenticacion.tienePermiso('Facturas.Ver');
  readonly puedeVerCocina = this.autenticacion.tienePermiso('Pedidos.Gestionar');

  readonly formularioBusqueda = this.constructorFormulario.nonNullable.group({
    texto: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(60)]]
  });
  readonly filtroMenu = this.constructorFormulario.nonNullable.control('');

  readonly formulario = this.constructorFormulario.group({
    modalidad: this.constructorFormulario.nonNullable.control<ModalidadPedido>('Mesa'),
    cargarAHabitacion: this.constructorFormulario.nonNullable.control(false),
    fechaHoraDeseada: this.constructorFormulario.nonNullable.control('', fechaFutura),
    instrucciones: this.constructorFormulario.nonNullable.control('', Validators.maxLength(300)),
    codigoDescuento: this.constructorFormulario.nonNullable.control('', [Validators.maxLength(20), Validators.pattern(/^\s*[A-Za-z0-9_-]*\s*$/)])
  });

  readonly formularioPago = this.constructorFormulario.group({
    metodoPagoId: this.constructorFormulario.nonNullable.control(1),
    referencia: this.constructorFormulario.nonNullable.control('', Validators.maxLength(100)),
    ultimosDigitos: this.constructorFormulario.nonNullable.control('', Validators.pattern(/^(\d{4})?$/))
  });

  huespedes: IHuespedEnCasa[] = [];
  resultados: ICliente[] = [];
  buscado = false;
  cliente: ICliente | null = null;
  clienteId: number | null = null;
  estadia: IHuespedEnCasa | null = null;

  categorias: ICategoriaPlatillo[] = [];
  platillos: IPlatillo[] = [];
  categoriaVisible: number | null = null;
  carrito: ILineaCarrito[] = [];

  pedido: IPedido | null = null;
  detalles: IDetallePedido[] = [];
  enviado = false;
  factura: IFactura | null = null;

  cargandoMenu = false;
  cargandoHuespedes = false;
  buscando = false;
  enviando = false;
  cobrando = false;
  errorMenu = '';
  errorCliente = '';
  error = '';
  errorPago = '';

  get ocupado(): boolean {
    return this.enviando || this.cobrando;
  }

  get modalidad(): ModalidadPedido {
    return this.formulario.controls.modalidad.value;
  }

  get cargaAHabitacion(): boolean {
    return this.formulario.controls.cargarAHabitacion.value;
  }

  // room service y cargo a la habitación necesitan estadía en curso
  get requiereEstadia(): boolean {
    return this.modalidad === 'RoomService' || this.cargaAHabitacion;
  }

  // quien no está hospedado paga en el momento; hasta cobrarlo no se toma otro pedido
  get faltaCobro(): boolean {
    return this.enviado && !!this.pedido && !this.pedido.cargoAhabitacion && !this.factura;
  }

  get bloqueaNuevoPedido(): boolean {
    return this.faltaCobro && this.puedeCobrar;
  }

  // solo se sabe si se pudieron consultar las reservaciones
  get sinEstadiaConocida(): boolean {
    return this.puedeVerReservaciones && !this.cargandoHuespedes && !!this.clienteId && !this.estadia;
  }

  get categoriasMenu(): ICategoriaPlatillo[] {
    return this.categorias.filter(categoria => categoria.activo && this.platillosDe(categoria.id).length > 0);
  }

  get platillosVisibles(): IPlatillo[] {
    const texto = this.filtroMenu.value.trim().toLowerCase();
    return this.platillos
      .filter(platillo => platillo.activo && this.categoriaActiva(platillo.categoriaId))
      .filter(platillo => this.categoriaVisible === null || platillo.categoriaId === this.categoriaVisible)
      .filter(platillo => !texto || platillo.nombre.toLowerCase().includes(texto)
        || (platillo.descripcion ?? '').toLowerCase().includes(texto))
      .sort((a, b) => Number(b.disponible) - Number(a.disponible) || a.nombre.localeCompare(b.nombre));
  }

  get cantidadArticulos(): number {
    return this.carrito.reduce((suma, linea) => suma + linea.cantidad, 0);
  }

  get estimado() {
    const subtotal = this.carrito.reduce((suma, linea) => suma + linea.platillo.precio * linea.cantidad, 0);
    return estimarTotales(subtotal, this.modalidad, PORCENTAJE_IVA);
  }

  get tiempoEstimado(): number {
    return this.carrito.reduce((maximo, linea) => Math.max(maximo, linea.platillo.tiempoPreparacion), 0);
  }

  get metodoPago() {
    return METODOS_PAGO.find(metodo => metodo.id === this.formularioPago.controls.metodoPagoId.value) ?? METODOS_PAGO[0];
  }

  get referenciaInvalida(): boolean {
    const campo = this.formularioPago.controls.referencia;
    return campo.touched && (campo.invalid || (this.metodoPago.requiereReferencia && !campo.value.trim()));
  }

  get digitosInvalidos(): boolean {
    const campo = this.formularioPago.controls.ultimosDigitos;
    return campo.touched && campo.invalid;
  }

  get fechaInvalida(): boolean {
    const campo = this.formulario.controls.fechaHoraDeseada;
    return campo.touched && campo.invalid;
  }

  get codigoInvalido(): boolean {
    const campo = this.formulario.controls.codigoDescuento;
    return campo.touched && campo.invalid;
  }

  get ahoraLocal(): string {
    const ahora = new Date();
    ahora.setMinutes(ahora.getMinutes() - ahora.getTimezoneOffset());
    return ahora.toISOString().slice(0, 16);
  }

  ngOnInit(): void {
    this.cargarMenu();
    this.cargarHuespedes();
    this.formularioPago.controls.metodoPagoId.valueChanges.pipe(takeUntilDestroyed(this.destruir)).subscribe(() => {
      if (!this.metodoPago.requiereReferencia) {
        this.formularioPago.controls.referencia.setValue('');
      }
      if (!this.metodoPago.pideDigitos) {
        this.formularioPago.controls.ultimosDigitos.setValue('');
      }
    });
  }

  cargarMenu(): void {
    this.cargandoMenu = true;
    this.errorMenu = '';
    forkJoin({ categorias: this.restaurante.listarCategorias(), platillos: this.restaurante.listarPlatillos() }).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargandoMenu = false)
    ).subscribe({
      next: ({ categorias, platillos }) => {
        this.categorias = [...categorias].sort((a, b) => a.id - b.id);
        this.platillos = platillos;
      },
      error: error => {
        const estado = (error as { status?: number } | null)?.status;
        this.errorMenu = estado === 403
          ? 'Su cuenta no tiene permiso para ver el menú. Para tomar pedidos necesita el permiso de crear pedidos; pídale a un administrador que lo revise.'
          : mensajeErrorApi(error, 'No se pudo consultar el menú.');
      }
    });
  }

  cargarHuespedes(): void {
    if (!this.puedeVerReservaciones) {
      return;
    }
    this.cargandoHuespedes = true;
    this.reservacionesServicio.listarTodas().pipe(
      map(reservaciones => reservaciones.filter(reservacion => reservacion.estadoReservacionId === ESTADO_RESERVACION.enCurso)),
      switchMap(enCurso => enCurso.length === 0 ? of<IHuespedEnCasa[]>([]) : forkJoin(enCurso.map(reservacion => forkJoin({
        cliente: this.puedeBuscarClientes
          ? this.clientesServicio.obtener(reservacion.clienteId).pipe(catchError(() => of(null)))
          : of(null),
        habitacion: this.numeroHabitacion(reservacion.id)
      }).pipe(map(({ cliente, habitacion }): IHuespedEnCasa => ({
        cliente, clienteId: reservacion.clienteId, reservacionId: reservacion.id, codigo: reservacion.codigo, habitacion
      })))))),
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargandoHuespedes = false)
    ).subscribe({
      next: huespedes => {
        this.huespedes = huespedes.sort((a, b) => (a.habitacion ?? '').localeCompare(b.habitacion ?? '', 'es', { numeric: true }));
        this.estadia = this.clienteId ? this.huespedes.find(huesped => huesped.clienteId === this.clienteId) ?? null : null;
      },
      error: () => this.huespedes = []
    });
  }

  buscarClientes(): void {
    const texto = this.formularioBusqueda.controls.texto;
    texto.markAsTouched();
    if (texto.invalid || this.buscando) {
      return;
    }
    this.buscando = true;
    this.errorCliente = '';
    this.clientesServicio.buscar(texto.value.trim(), 1, 10).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.buscando = false)
    ).subscribe({
      next: clientes => {
        this.resultados = clientes;
        this.buscado = true;
      },
      error: error => this.errorCliente = mensajeErrorApi(error, 'No se pudo buscar el cliente.')
    });
  }

  elegirHuesped(huesped: IHuespedEnCasa): void {
    this.elegir(huesped.clienteId, huesped.cliente);
    this.formulario.controls.modalidad.setValue('RoomService');
  }

  elegirCliente(cliente: ICliente): void {
    this.elegir(cliente.id, cliente);
  }

  cambiarCliente(): void {
    if (this.ocupado || this.pedido) {
      return;
    }
    this.cliente = null;
    this.clienteId = null;
    this.estadia = null;
    this.formulario.controls.cargarAHabitacion.setValue(false);
  }

  nombreCliente(cliente: ICliente | null, id: number): string {
    return cliente ? `${cliente.nombres} ${cliente.apellidos}` : `Cliente #${id}`;
  }

  platillosDe(categoriaId: number): IPlatillo[] {
    return this.platillos.filter(platillo => platillo.activo && platillo.categoriaId === categoriaId);
  }

  nombreCategoria(id: number): string {
    return this.categorias.find(categoria => categoria.id === id)?.nombre ?? '';
  }

  cantidadEnCarrito(platilloId: number): number {
    return this.carrito.find(linea => linea.platillo.id === platilloId)?.cantidad ?? 0;
  }

  agregar(platillo: IPlatillo): void {
    if (!platillo.disponible || this.ocupado || this.enviado) {
      return;
    }
    const linea = this.carrito.find(fila => fila.platillo.id === platillo.id);
    if (linea) {
      linea.cantidad = Math.min(MAX_CANTIDAD, linea.cantidad + 1);
    } else {
      this.carrito = [...this.carrito, { platillo, cantidad: 1 }];
    }
  }

  cambiarCantidad(linea: ILineaCarrito, cambio: number): void {
    if (this.ocupado || this.enviado) {
      return;
    }
    const cantidad = linea.cantidad + cambio;
    if (cantidad <= 0) {
      this.quitar(linea);
      return;
    }
    linea.cantidad = Math.min(MAX_CANTIDAD, cantidad);
  }

  quitar(linea: ILineaCarrito): void {
    if (!this.ocupado && !this.enviado) {
      this.carrito = this.carrito.filter(fila => fila !== linea);
    }
  }

  // si algo falla a medio camino, lo que falta queda en el carrito
  // y reintentar sigue sobre el mismo pedido
  enviar(): void {
    const clienteId = this.clienteId;
    if (!clienteId || this.ocupado || this.enviado) {
      return;
    }
    this.formulario.markAllAsTouched();
    this.error = '';
    if (this.formulario.invalid) {
      this.error = 'Revise la hora deseada, las instrucciones y el código de descuento.';
      return;
    }
    // con el pedido ya creado y sin platillos pendientes, reintentar solo lo vuelve a cargar
    if (this.carrito.length === 0 && !this.pedido) {
      this.error = 'Agregue al menos un platillo al pedido.';
      return;
    }
    if (this.requiereEstadia && this.sinEstadiaConocida) {
      this.error = 'El cliente no tiene una estadía en curso: elija Mesa o Piscina y que pague en el momento.';
      return;
    }
    this.enviando = true;
    const pedido$: Observable<IPedido> = this.pedido ? of(this.pedido) : this.restaurante.crearPedido(this.datosPedido(clienteId)).pipe(
      tap(pedido => this.pedido = pedido)
    );
    pedido$.pipe(
      switchMap(pedido => from([...this.carrito]).pipe(
        concatMap(linea => this.restaurante.agregarPlatillo(pedido.id, linea.platillo.id, linea.cantidad).pipe(
          tap(() => this.carrito = this.carrito.filter(fila => fila !== linea))
        )),
        defaultIfEmpty(true),
        last(),
        // recepción lo deja pendiente y la cocina lo confirma; quien maneja la cocina lo confirma de una vez
        switchMap(() => this.puedeVerCocina ? this.restaurante.cambiarEstado(pedido.id, ESTADO_PEDIDO.confirmado) : of(true)),
        switchMap(() => this.recargarPedido(pedido.id))
      )),
      takeUntilDestroyed(this.destruir),
      finalize(() => this.enviando = false)
    ).subscribe({
      next: () => {
        this.enviado = true;
        setTimeout(() => document.getElementById('pedido-resultado-titulo')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      },
      error: error => this.error = this.mensajeEnvio(error)
    });
  }

  cobrar(): void {
    const pedido = this.pedido;
    if (!pedido || this.ocupado || this.factura) {
      return;
    }
    this.formularioPago.markAllAsTouched();
    this.errorPago = '';
    if (this.formularioPago.invalid || this.referenciaInvalida) {
      this.errorPago = 'Revise los datos del pago.';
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
      next: factura => this.factura = factura,
      error: error => {
        const estado = (error as { status?: number } | null)?.status;
        this.errorPago = estado === 409
          ? 'El pedido ya fue pagado o ya existe un pago con esa referencia.'
          : mensajeErrorApi(error, 'No se pudo registrar el pago del pedido.').startsWith('La operación no cumple')
            ? 'No se pudo cobrar el pedido. Revise el método de pago y la referencia.'
            : mensajeErrorApi(error, 'No se pudo registrar el pago del pedido.');
      }
    });
  }

  nuevoPedido(): void {
    if (this.ocupado || this.bloqueaNuevoPedido) {
      return;
    }
    this.pedido = null;
    this.detalles = [];
    this.carrito = [];
    this.enviado = false;
    this.factura = null;
    this.error = '';
    this.errorPago = '';
    this.formulario.reset({ modalidad: 'Mesa', cargarAHabitacion: false, fechaHoraDeseada: '', instrucciones: '', codigoDescuento: '' });
    this.formularioPago.reset({ metodoPagoId: 1, referencia: '', ultimosDigitos: '' });
    this.cambiarCliente();
    this.cargarHuespedes();
    setTimeout(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
  }

  nombrePlatillo(id: number): string {
    return this.platillos.find(platillo => platillo.id === id)?.nombre ?? `Platillo #${id}`;
  }

  nombreModalidad(modalidad: string): string {
    return nombreModalidad(modalidad);
  }

  nombreEstado(id: number): string {
    return nombreEstadoPedido(id);
  }

  claseEstado(id: number): string {
    return claseEstadoPedido(id);
  }

  private elegir(clienteId: number, cliente: ICliente | null): void {
    if (this.ocupado || this.pedido) {
      return;
    }
    this.clienteId = clienteId;
    this.cliente = cliente;
    this.estadia = this.huespedes.find(huesped => huesped.clienteId === clienteId) ?? null;
    // hospedado: todo va a su cuenta; la api lo hace igual aunque aquí no se sepa
    this.formulario.controls.cargarAHabitacion.setValue(!!this.estadia);
    if (!this.estadia && this.puedeVerReservaciones) {
      if (this.modalidad === 'RoomService') {
        this.formulario.controls.modalidad.setValue('Mesa');
      }
    }
    this.error = '';
  }

  private categoriaActiva(id: number): boolean {
    return this.categorias.find(categoria => categoria.id === id)?.activo ?? false;
  }

  private datosPedido(clienteId: number) {
    const valores = this.formulario.getRawValue();
    return {
      clienteId,
      modalidad: valores.modalidad,
      cargarAHabitacion: valores.cargarAHabitacion,
      fechaHoraDeseada: valores.fechaHoraDeseada ? `${valores.fechaHoraDeseada}:00` : null,
      instrucciones: valores.instrucciones.trim() || null,
      codigoDescuento: valores.codigoDescuento.trim().toUpperCase() || null
    };
  }

  private recargarPedido(id: number): Observable<void> {
    return forkJoin({ pedido: this.restaurante.obtenerPedido(id), detalles: this.restaurante.listarDetalles(id) }).pipe(
      map(({ pedido, detalles }) => {
        this.pedido = pedido;
        this.detalles = detalles;
      })
    );
  }

  private numeroHabitacion(reservacionId: number): Observable<string | null> {
    return this.reservacionesServicio.listarHabitaciones(reservacionId).pipe(
      switchMap(habitaciones => habitaciones.length
        ? this.habitacionesServicio.obtener(habitaciones[0].habitacionId).pipe(map(habitacion => habitacion.numero))
        : of(null)),
      catchError(() => of(null))
    );
  }

  private mensajeEnvio(error: unknown): string {
    const mensaje = mensajeErrorApi(error, 'No se pudo enviar el pedido.');
    if (!mensaje.startsWith('La operación no cumple')) {
      return mensaje;
    }
    if (!this.pedido) {
      return this.requiereEstadia
        ? 'No se pudo crear el pedido. Room service y el cargo a la habitación exigen que el cliente tenga una estadía en curso; revise también el código de descuento.'
        : 'No se pudo crear el pedido. Revise que el cliente esté activo y que el código de descuento sea válido para el restaurante.';
    }
    return 'Uno de los platillos ya no está disponible. Quítelo del pedido y vuelva a intentar: lo demás ya quedó registrado.';
  }
}
