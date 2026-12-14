import { DatePipe } from '@angular/common';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Observable, catchError, finalize, forkJoin, map, of, switchMap } from 'rxjs';
import { ICliente } from '../../modelo/cliente';
import { HORA_CHECK_OUT, IEstadia, PORCENTAJE_IVA, PORCENTAJE_LATE_CHECKOUT, horaActual } from '../../modelo/estadia';
import { ICargoAdicional, IDetalleCuenta, IFactura, IPago, saldoPago } from '../../modelo/finanzas';
import { IHabitacion } from '../../modelo/habitacion';
import { ESTADO_RESERVACION, IReservacion, contarNoches, fechaIso } from '../../modelo/reservacion';
import { ITipoHabitacion } from '../../modelo/tipo-habitacion';
import { ColonesPipe } from '../../pipes/colones.pipe';
import { AutenticacionService } from '../../services/autenticacion.service';
import { ClienteService } from '../../services/cliente.service';
import { EstadiaService } from '../../services/estadia.service';
import { FinanzasService } from '../../services/finanzas.service';
import { HabitacionService } from '../../services/habitacion.service';
import { ReservacionService } from '../../services/reservacion.service';
import { mensajeErrorApi } from '../../services/respuesta-api';
import { TipoHabitacionService } from '../../services/tipo-habitacion.service';

interface IHabitacionDetalle {
  habitacion: IHabitacion;
  tipo: ITipoHabitacion | null;
}

interface ICuenta {
  // una reservación puede tener varias habitaciones
  habitaciones: IHabitacionDetalle[];
  estadia: IEstadia | null;
  cargos: ICargoAdicional[];
  // null si no se pudo consultar, por ejemplo sin Pagos.Leer
  pago: IPago | null;
  // cada concepto que se cobra; null si no se pudo consultar
  detalle: IDetalleCuenta | null;
}

@Component({
  selector: 'app-salidas',
  standalone: true,
  imports: [ReactiveFormsModule, DatePipe, ColonesPipe],
  templateUrl: './salidas.component.html',
  styleUrl: './salidas.component.css'
})
export class SalidasComponent implements OnInit {
  private readonly reservaciones = inject(ReservacionService);
  private readonly estadias = inject(EstadiaService);
  private readonly finanzas = inject(FinanzasService);
  private readonly clientesServicio = inject(ClienteService);
  private readonly habitacionesServicio = inject(HabitacionService);
  private readonly tiposServicio = inject(TipoHabitacionService);
  private readonly autenticacion = inject(AutenticacionService);
  private readonly constructorFormulario = inject(FormBuilder);
  private readonly destruir = inject(DestroyRef);

  reloj: () => Date = () => new Date();

  readonly horaCheckOut = HORA_CHECK_OUT;
  readonly porcentajeLate = PORCENTAJE_LATE_CHECKOUT;
  readonly puedeVerClientes = this.autenticacion.tienePermiso('Clientes.Leer');
  readonly puedeVerPagos = this.autenticacion.tienePermiso('Pagos.Leer');
  readonly puedeVerFacturas = this.autenticacion.tienePermiso('Facturas.Ver');
  readonly filtro = this.constructorFormulario.nonNullable.control('');

  todas: IReservacion[] = [];
  clientes = new Map<number, ICliente | null>();
  tipos: ITipoHabitacion[] | null = null;

  seleccionada: IReservacion | null = null;
  cuenta: ICuenta | null = null;
  finalizada: { reservacion: IReservacion; factura: IFactura | null; pago: IPago | null } | null = null;

  cargando = false;
  cargandoDetalle = false;
  enviando = false;
  mensajeEnvio = '';
  errorEnvio = '';
  guardando = false;
  errorLista = '';
  error = '';

  get hoy(): string {
    return fechaIso(this.reloj());
  }

  get ocupado(): boolean {
    return this.guardando || this.cargandoDetalle;
  }

  get enCurso(): IReservacion[] {
    const texto = this.filtro.value.trim().toLowerCase();
    return this.todas
      .filter(reservacion => reservacion.estadoReservacionId === ESTADO_RESERVACION.enCurso)
      .filter(reservacion => !texto || reservacion.codigo.toLowerCase().includes(texto)
        || this.nombreCliente(reservacion.clienteId).toLowerCase().includes(texto))
      .sort((a, b) => a.fechaFin.localeCompare(b.fechaFin) || a.id - b.id);
  }

  get salenHoy(): number {
    return this.enCurso.filter(reservacion => reservacion.fechaFin <= this.hoy).length;
  }

  get saldo(): number | null {
    const pago = this.cuenta?.pago;
    return pago ? saldoPago(pago) : null;
  }

  get totalCargos(): number {
    return (this.cuenta?.cargos ?? []).reduce((suma, cargo) => suma + cargo.monto + cargo.impuesto, 0);
  }

  // la salida tardía se cobra una sola vez
  get salidaTardia(): boolean {
    const reservacion = this.seleccionada;
    if (!reservacion || this.cuenta?.cargos.some(cargo => cargo.esLateCheckout)) {
      return false;
    }
    return this.hoy > reservacion.fechaFin || (this.hoy === reservacion.fechaFin && horaActual(this.reloj()) > HORA_CHECK_OUT);
  }

  // estimado, el monto real lo calcula la base
  get cargoTardioEstimado(): number {
    const reservacion = this.seleccionada;
    if (!reservacion) {
      return 0;
    }
    const noches = Math.max(contarNoches(reservacion.fechaInicio, reservacion.fechaFin), 1);
    const monto = Math.round(reservacion.subtotal / noches * PORCENTAJE_LATE_CHECKOUT) / 100;
    return Math.round(monto * (100 + PORCENTAJE_IVA)) / 100;
  }

  // salir antes no devuelve noches: se pide confirmarlo para que no pase sin querer
  confirmaAnticipada = false;

  get salidaAnticipada(): boolean {
    return !!this.seleccionada && this.seleccionada.fechaFin > this.hoy;
  }

  get nochesSinUsar(): number {
    return this.seleccionada && this.salidaAnticipada ? contarNoches(this.hoy, this.seleccionada.fechaFin) : 0;
  }

  get puedeRegistrar(): boolean {
    if (!this.seleccionada || this.seleccionada.estadoReservacionId !== ESTADO_RESERVACION.enCurso) {
      return false;
    }
    if (this.salidaAnticipada && !this.confirmaAnticipada) {
      return false;
    }
    // con saldo conocido debe estar en cero; el cargo por salida tardía
    // lo agrega la base al registrar la salida y luego se vuelve a intentar
    return this.saldo === null || this.saldo === 0;
  }

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    if (this.cargando) {
      return;
    }
    this.cargando = true;
    this.errorLista = '';
    this.reservaciones.listarTodas().pipe(
      switchMap(todas => this.cargarClientes(todas
        .filter(reservacion => reservacion.estadoReservacionId === ESTADO_RESERVACION.enCurso)
        .map(reservacion => reservacion.clienteId)).pipe(map(() => todas))),
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargando = false)
    ).subscribe({
      next: todas => this.todas = todas,
      error: error => this.errorLista = mensajeErrorApi(error, 'No se pudieron consultar las reservaciones.')
    });
  }

  seleccionar(reservacion: IReservacion): void {
    if (this.ocupado) {
      return;
    }
    this.error = '';
    this.finalizada = null;
    this.confirmaAnticipada = false;
    this.seleccionada = reservacion;
    this.cuenta = null;
    this.cargandoDetalle = true;
    forkJoin({
      reservacion: this.reservaciones.obtener(reservacion.id),
      cuenta: this.cargarCuenta(reservacion)
    }).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargandoDetalle = false)
    ).subscribe({
      next: ({ reservacion: actual, cuenta }) => {
        this.seleccionada = actual;
        this.cuenta = cuenta;
        this.actualizarFila(actual);
        setTimeout(() => document.getElementById('salida-titulo')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      },
      error: error => {
        this.seleccionada = null;
        this.error = mensajeErrorApi(error, 'No se pudieron consultar los datos de la estadía.');
      }
    });
  }

  cerrar(): void {
    if (!this.ocupado) {
      this.seleccionada = null;
      this.cuenta = null;
      this.error = '';
    }
  }

  registrarSalida(): void {
    const reservacion = this.seleccionada;
    if (!reservacion || this.ocupado || !this.puedeRegistrar) {
      return;
    }
    this.error = '';
    this.guardando = true;
    this.estadias.registrarSalida(reservacion.id).pipe(
      switchMap(() => forkJoin({
        reservacion: this.reservaciones.obtener(reservacion.id).pipe(catchError(() => of(reservacion))),
        pago: this.consultarPago(reservacion)
      })),
      switchMap(({ reservacion: actual, pago }) => forkJoin({
        reservacion: of(actual),
        pago: of(pago),
        factura: pago?.facturaId && this.puedeVerFacturas
          ? this.finanzas.obtenerFactura(pago.facturaId).pipe(catchError(() => of(null)))
          : of(null)
      })),
      takeUntilDestroyed(this.destruir),
      finalize(() => this.guardando = false)
    ).subscribe({
      next: resultado => {
        this.finalizada = resultado;
        this.mensajeEnvio = '';
        this.errorEnvio = '';
        this.actualizarFila(resultado.reservacion);
        this.seleccionada = null;
        this.cuenta = null;
        setTimeout(() => document.getElementById('finalizada-titulo')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      },
      error: error => this.manejarErrorSalida(error, reservacion)
    });
  }

  // el check-out ya la manda sola; esto es por si el cliente no la recibió
  reenviarFactura(factura: IFactura): void {
    if (this.enviando) {
      return;
    }
    this.mensajeEnvio = '';
    this.errorEnvio = '';
    this.enviando = true;
    this.finanzas.enviarFactura(factura.id).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.enviando = false)
    ).subscribe({
      next: () => this.mensajeEnvio = `Se reenvió la factura ${factura.numeroFactura}.`,
      error: error => this.errorEnvio = mensajeErrorApi(error, 'No se pudo reenviar la factura por correo.')
    });
  }

  nombreCliente(id: number): string {
    const cliente = this.clientes.get(id);
    if (cliente) {
      return `${cliente.nombres} ${cliente.apellidos}`;
    }
    // sin permiso para leer clientes se usa el nombre que manda la api
    return [this.seleccionada, ...this.todas].find(registro => registro?.clienteId === id && registro?.clienteNombre)?.clienteNombre
      ?? `Cliente #${id}`;
  }

  correoCliente(id: number): string {
    return this.clientes.get(id)?.email ?? '';
  }

  textoSalida(reservacion: IReservacion): string {
    if (reservacion.fechaFin === this.hoy) {
      return 'Sale hoy';
    }
    if (reservacion.fechaFin < this.hoy) {
      const dias = contarNoches(reservacion.fechaFin, this.hoy);
      return `Atrasada ${dias} ${dias === 1 ? 'día' : 'días'}`;
    }
    const dias = contarNoches(this.hoy, reservacion.fechaFin);
    return `Sale en ${dias} ${dias === 1 ? 'día' : 'días'}`;
  }

  claseSalida(reservacion: IReservacion): string {
    if (reservacion.fechaFin < this.hoy) {
      return 'estado estado-cancelada';
    }
    return reservacion.fechaFin === this.hoy ? 'estado estado-pendiente' : 'estado estado-curso';
  }

  noches(reservacion: IReservacion): number {
    return contarNoches(reservacion.fechaInicio, reservacion.fechaFin);
  }

  textoHuespedes(adultos: number, ninos: number): string {
    const textoAdultos = `${adultos} ${adultos === 1 ? 'adulto' : 'adultos'}`;
    return ninos > 0 ? `${textoAdultos} · ${ninos} ${ninos === 1 ? 'niño' : 'niños'}` : textoAdultos;
  }

  fecha(texto: string): Date {
    const [anio, mes, dia] = texto.split('-').map(Number);
    return new Date(anio, mes - 1, dia);
  }

  private cargarCuenta(reservacion: IReservacion): Observable<ICuenta> {
    return forkJoin({
      habitaciones: this.cargarHabitaciones(reservacion.id),
      estadia: this.estadias.listar(reservacion.id).pipe(
        map(estadias => estadias[estadias.length - 1] ?? null),
        catchError(() => of(null))),
      cargos: this.finanzas.listarCargos(reservacion.id).pipe(catchError(() => of<ICargoAdicional[]>([]))),
      pago: this.consultarPago(reservacion),
      detalle: this.puedeVerPagos
        ? this.finanzas.obtenerDetalleCuenta(reservacion.id).pipe(catchError(() => of(null)))
        : of(null)
    });
  }

  private consultarPago(reservacion: IReservacion): Observable<IPago | null> {
    return this.puedeVerPagos
      ? this.finanzas.obtenerPagoReservacion(reservacion.clienteId, reservacion.id).pipe(catchError(() => of(null)))
      : of(null);
  }

  private cargarHabitaciones(reservacionId: number): Observable<IHabitacionDetalle[]> {
    const tipos$ = this.tipos ? of(this.tipos) : this.tiposServicio.listar().pipe(catchError(() => of<ITipoHabitacion[]>([])));
    return this.reservaciones.listarHabitaciones(reservacionId).pipe(
      switchMap(habitaciones => habitaciones.length
        ? forkJoin({
          lista: forkJoin(habitaciones.map(registro => this.habitacionesServicio.obtener(registro.habitacionId))),
          tipos: tipos$
        }).pipe(
          map(({ lista, tipos }) => {
            this.tipos = tipos;
            return lista.map(habitacion => ({ habitacion, tipo: tipos.find(tipo => tipo.id === habitacion.tipoHabitacionId) ?? null }));
          }))
        : of<IHabitacionDetalle[]>([])),
      catchError(() => of<IHabitacionDetalle[]>([]))
    );
  }

  private cargarClientes(ids: number[]): Observable<void> {
    const pendientes = [...new Set(ids)].filter(id => !this.clientes.has(id));
    if (!this.puedeVerClientes || pendientes.length === 0) {
      return of(undefined);
    }
    return forkJoin(pendientes.map(id => this.clientesServicio.obtener(id).pipe(catchError(() => of(null))))).pipe(
      map(clientes => {
        pendientes.forEach((id, indice) => this.clientes.set(id, clientes[indice]));
      })
    );
  }

  private actualizarFila(reservacion: IReservacion): void {
    this.todas = this.todas.map(fila => fila.id === reservacion.id ? reservacion : fila);
  }

  // si se agrega el cargo por salida tardía la api da error,
  // se vuelve a consultar la cuenta para mostrar el saldo real
  private manejarErrorSalida(error: unknown, reservacion: IReservacion): void {
    const mensaje = mensajeErrorApi(error, 'No se pudo registrar la salida.');
    if (mensaje.startsWith('La operación no cumple las reglas del hospedaje')) {
      this.error = 'No se pudo registrar la salida. Revise que el huésped no tenga pedidos del restaurante cargados a la '
        + 'habitación sin entregar o cancelar, y que la estadía siga en curso.';
    } else {
      this.error = `${mensaje} Si el huésped tiene saldo pendiente (por ejemplo, el cargo por salida tardía), `
        + 'registre el pago y vuelva a intentar.';
    }
    this.cargarCuenta(reservacion).pipe(takeUntilDestroyed(this.destruir)).subscribe(cuenta => {
      if (this.seleccionada?.id === reservacion.id) {
        this.cuenta = cuenta;
      }
    });
  }
}
