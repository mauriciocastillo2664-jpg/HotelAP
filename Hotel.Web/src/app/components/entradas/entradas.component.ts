import { HuespedesReservaComponent } from '../huespedes-reserva/huespedes-reserva.component';
import { DatePipe } from '@angular/common';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Observable, catchError, finalize, forkJoin, map, of, switchMap } from 'rxjs';
import { ICliente } from '../../modelo/cliente';
import { ESTADOS_HABITACION_LISTA, HORA_CHECK_IN, IEstadia, horaActual } from '../../modelo/estadia';
import { IHabitacion } from '../../modelo/habitacion';
import { ESTADO_RESERVACION, IReservacion, contarNoches, fechaIso, sumarDias } from '../../modelo/reservacion';
import { ITipoHabitacion } from '../../modelo/tipo-habitacion';
import { ColonesPipe } from '../../pipes/colones.pipe';
import { AutenticacionService } from '../../services/autenticacion.service';
import { ClienteService } from '../../services/cliente.service';
import { EstadiaService } from '../../services/estadia.service';
import { HabitacionService } from '../../services/habitacion.service';
import { ReservacionService } from '../../services/reservacion.service';
import { mensajeErrorApi } from '../../services/respuesta-api';
import { TipoHabitacionService } from '../../services/tipo-habitacion.service';

const DIAS_PROXIMOS = 7;

const ESTADOS_RESERVA_ACTIVA: readonly number[] = [ESTADO_RESERVACION.pendientePago, ESTADO_RESERVACION.confirmada];

const NOMBRES_ESTADO_HABITACION: Record<number, string> = {
  1: 'Disponible', 2: 'Reservada', 3: 'Ocupada', 4: 'En limpieza', 5: 'En mantenimiento', 6: 'Bloqueada'
};

interface IHabitacionDetalle {
  habitacion: IHabitacion;
  tipo: ITipoHabitacion | null;
}

@Component({
  selector: 'app-entradas',
  standalone: true,
  imports: [HuespedesReservaComponent, ReactiveFormsModule, DatePipe, ColonesPipe, RouterLink],
  templateUrl: './entradas.component.html',
  styleUrl: './entradas.component.css'
})
export class EntradasComponent implements OnInit {
  private readonly reservaciones = inject(ReservacionService);
  private readonly estadias = inject(EstadiaService);
  private readonly clientesServicio = inject(ClienteService);
  private readonly habitacionesServicio = inject(HabitacionService);
  private readonly tiposServicio = inject(TipoHabitacionService);
  private readonly autenticacion = inject(AutenticacionService);
  private readonly constructorFormulario = inject(FormBuilder);
  private readonly destruir = inject(DestroyRef);

  reloj: () => Date = () => new Date();

  readonly horaCheckIn = HORA_CHECK_IN;
  readonly puedeVerClientes = this.autenticacion.tienePermiso('Clientes.Leer');
  readonly puedeVerReservaciones = this.autenticacion.tienePermiso('Reservaciones.Leer');
  readonly filtro = this.constructorFormulario.nonNullable.control('');
  huespedesCompletos = false;
  actualizandoHuespedes = false;
  versionHuespedes = '';
  readonly identidadVerificada = this.constructorFormulario.nonNullable.control(false);
  readonly autorizacion = this.constructorFormulario.nonNullable.control(false);

  todas: IReservacion[] = [];
  clientes = new Map<number, ICliente | null>();
  tipos: ITipoHabitacion[] | null = null;

  seleccionada: IReservacion | null = null;
  // una reservación puede tener varias habitaciones
  detalles: IHabitacionDetalle[] = [];
  registrada: { reservacion: IReservacion; estadia: IEstadia | null } | null = null;

  cargando = false;
  cargandoDetalle = false;
  guardando = false;
  errorLista = '';
  error = '';

  get hoy(): string {
    return fechaIso(this.reloj());
  }

  get ocupado(): boolean {
    return this.guardando || this.cargandoDetalle || this.actualizandoHuespedes;
  }

  // confirmadas cuya estadía ya empezó y no ha terminado
  get llegadas(): IReservacion[] {
    return this.filtrar(this.todas.filter(reservacion => reservacion.estadoReservacionId === ESTADO_RESERVACION.confirmada
      && this.enFechas(reservacion)));
  }

  // su estadía ya empezó (hoy o antes) pero no han pagado el anticipo
  get sinAnticipo(): IReservacion[] {
    return this.filtrar(this.todas.filter(reservacion => reservacion.estadoReservacionId === ESTADO_RESERVACION.pendientePago
      && this.enFechas(reservacion)));
  }

  get proximas(): IReservacion[] {
    const limite = sumarDias(this.hoy, DIAS_PROXIMOS);
    return this.filtrar(this.todas.filter(reservacion =>
      ESTADOS_RESERVA_ACTIVA.includes(reservacion.estadoReservacionId)
      && reservacion.fechaInicio > this.hoy && reservacion.fechaInicio <= limite));
  }

  get habitacionLista(): boolean {
    return this.detalles.length > 0 && this.noListas.length === 0;
  }

  get noListas(): IHabitacionDetalle[] {
    return this.detalles.filter(info => !ESTADOS_HABITACION_LISTA.includes(info.habitacion.estadoHabitacionId));
  }

  // antes de la hora de check-in hace falta autorización de un supervisor
  get requiereAutorizacion(): boolean {
    return !!this.seleccionada && this.seleccionada.fechaInicio === this.hoy && horaActual(this.reloj()) < HORA_CHECK_IN;
  }

  get puedeRegistrar(): boolean {
    return this.huespedesCompletos && this.identidadVerificada.value && !!this.versionHuespedes
      && !!this.seleccionada && this.seleccionada.estadoReservacionId === ESTADO_RESERVACION.confirmada
      && this.enFechas(this.seleccionada) && (this.habitacionLista || this.detalles.length === 0)
      && (!this.requiereAutorizacion || this.autorizacion.value);
  }

  actualizarHuespedes(completo: boolean): void {
    this.huespedesCompletos = completo;
    this.identidadVerificada.setValue(false);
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
        .filter(reservacion => ESTADOS_RESERVA_ACTIVA.includes(reservacion.estadoReservacionId))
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
    this.registrada = null;
    this.huespedesCompletos = false;
    this.versionHuespedes = '';
    this.identidadVerificada.setValue(false);
    this.autorizacion.setValue(false);
    this.cargandoDetalle = true;
    this.seleccionada = reservacion;
    this.detalles = [];
    // se vuelve a consultar para tener el estado actual
    forkJoin({
      reservacion: this.reservaciones.obtener(reservacion.id),
      detalles: this.cargarHabitaciones(reservacion.id)
    }).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargandoDetalle = false)
    ).subscribe({
      next: ({ reservacion: actual, detalles }) => {
        this.seleccionada = actual;
        this.detalles = detalles;
        this.actualizarFila(actual);
        setTimeout(() => document.getElementById('entrada-titulo')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      },
      error: error => {
        this.seleccionada = null;
        this.error = mensajeErrorApi(error, 'No se pudieron consultar los datos de la reservación.');
      }
    });
  }

  cerrar(): void {
    if (!this.ocupado) {
      this.seleccionada = null;
      this.detalles = [];
      this.error = '';
    }
  }

  registrarEntrada(): void {
    const reservacion = this.seleccionada;
    if (!reservacion || this.ocupado || !this.puedeRegistrar) {
      return;
    }
    this.error = '';
    this.guardando = true;
    this.estadias.registrarEntrada(reservacion.id, this.requiereAutorizacion && this.autorizacion.value,
      this.identidadVerificada.value, this.versionHuespedes).pipe(
      switchMap(() => forkJoin({
        reservacion: this.reservaciones.obtener(reservacion.id).pipe(catchError(() => of(reservacion))),
        estadias: this.estadias.listar(reservacion.id).pipe(catchError(() => of<IEstadia[]>([])))
      })),
      takeUntilDestroyed(this.destruir),
      finalize(() => this.guardando = false)
    ).subscribe({
      next: ({ reservacion: actual, estadias }) => {
        this.registrada = { reservacion: actual, estadia: estadias[estadias.length - 1] ?? null };
        this.actualizarFila(actual);
        this.seleccionada = null;
        this.detalles = [];
        setTimeout(() => document.getElementById('registrada-titulo')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      },
      error: error => this.error = this.mensajeEntrada(error)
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

  nombreEstadoHabitacion(id: number): string {
    return NOMBRES_ESTADO_HABITACION[id] ?? `Estado #${id}`;
  }

  claseEstadoHabitacion(id: number): string {
    if (ESTADOS_HABITACION_LISTA.includes(id)) {
      return 'estado estado-disponible';
    }
    return id === 4 ? 'estado estado-limpieza' : id === 3 ? 'estado estado-ocupada' : 'estado estado-fuera';
  }

  noches(reservacion: IReservacion): number {
    return contarNoches(reservacion.fechaInicio, reservacion.fechaFin);
  }

  textoHuespedes(adultos: number, ninos: number): string {
    const textoAdultos = `${adultos} ${adultos === 1 ? 'adulto' : 'adultos'}`;
    return ninos > 0 ? `${textoAdultos} · ${ninos} ${ninos === 1 ? 'niño' : 'niños'}` : textoAdultos;
  }

  textoLlegada(reservacion: IReservacion): string {
    if (reservacion.fechaInicio === this.hoy) {
      return 'Llega hoy';
    }
    const dias = contarNoches(reservacion.fechaInicio, this.hoy);
    return `Atrasada ${dias} ${dias === 1 ? 'día' : 'días'}`;
  }

  fecha(texto: string): Date {
    const [anio, mes, dia] = texto.split('-').map(Number);
    return new Date(anio, mes - 1, dia);
  }

  private enFechas(reservacion: IReservacion): boolean {
    return reservacion.fechaInicio <= this.hoy && this.hoy < reservacion.fechaFin;
  }

  private filtrar(lista: IReservacion[]): IReservacion[] {
    const texto = this.filtro.value.trim().toLowerCase();
    return lista
      .filter(reservacion => !texto || reservacion.codigo.toLowerCase().includes(texto)
        || this.nombreCliente(reservacion.clienteId).toLowerCase().includes(texto))
      .sort((a, b) => a.fechaInicio.localeCompare(b.fechaInicio) || a.id - b.id);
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

  // la api da un mensaje genérico, aquí se explican las causas posibles
  private mensajeEntrada(error: unknown): string {
    const estado = (error as { status?: number } | null)?.status;
    const mensaje = mensajeErrorApi(error, 'No se pudo registrar la entrada.');
    if (estado === 409) {
      return 'No se pudo registrar la entrada: la habitación todavía no está lista (ocupada, en limpieza o fuera de servicio) '
        + 'o la reservación ya tiene la entrada registrada. Actualice la lista y revise el estado de la habitación.';
    }
    if (mensaje.startsWith('La operación no cumple las reglas del hospedaje')) {
      return `No se pudo registrar la entrada. Revise que la reservación esté confirmada, que hoy esté dentro de sus fechas `
        + `y, si llega antes de las ${HORA_CHECK_IN}, que un supervisor haya autorizado la entrada anticipada.`;
    }
    return mensaje;
  }
}
