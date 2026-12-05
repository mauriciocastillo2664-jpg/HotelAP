import { DatePipe } from '@angular/common';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Observable, catchError, finalize, forkJoin, map, of, switchMap } from 'rxjs';
import { ICliente } from '../../modelo/cliente';
import { IHabitacion } from '../../modelo/habitacion';
import {
  ESTADOS_EDITABLES, ESTADO_RESERVACION, IEstadoReservacion, IHistorialReservacion, IHuespedReservacion, IReservacion,
  contarNoches, fechaIso, nombreEstadoReservacion
} from '../../modelo/reservacion';
import { ITipoHabitacion } from '../../modelo/tipo-habitacion';
import { ColonesPipe } from '../../pipes/colones.pipe';
import { AutenticacionService } from '../../services/autenticacion.service';
import { ClienteService } from '../../services/cliente.service';
import { HabitacionService } from '../../services/habitacion.service';
import { ReservacionService } from '../../services/reservacion.service';
import { mensajeErrorApi } from '../../services/respuesta-api';
import { TipoHabitacionService } from '../../services/tipo-habitacion.service';

/** Habitación de la reservación con su tipo, para mostrarla y validar la capacidad al modificar. */
interface IHabitacionReservada {
  habitacion: IHabitacion;
  tipo: ITipoHabitacion | null;
}

function enteroValido(control: AbstractControl<number | null>): ValidationErrors | null {
  return control.value === null || Number.isInteger(control.value) ? null : { entero: true };
}

function fechasValidas(grupo: AbstractControl): ValidationErrors | null {
  const inicio: string = grupo.get('fechaInicio')?.value ?? '';
  const fin: string = grupo.get('fechaFin')?.value ?? '';
  return inicio && fin && fin <= inicio ? { fechasInvertidas: true } : null;
}

@Component({
  selector: 'app-reservaciones',
  standalone: true,
  imports: [ReactiveFormsModule, DatePipe, ColonesPipe, RouterLink],
  templateUrl: './reservaciones.component.html',
  styleUrl: './reservaciones.component.css'
})
export class ReservacionesComponent implements OnInit {
  private readonly servicio = inject(ReservacionService);
  private readonly clientesServicio = inject(ClienteService);
  private readonly habitacionesServicio = inject(HabitacionService);
  private readonly tiposServicio = inject(TipoHabitacionService);
  private readonly autenticacion = inject(AutenticacionService);
  private readonly ruta = inject(ActivatedRoute);
  private readonly constructorFormulario = inject(FormBuilder);
  private readonly destruir = inject(DestroyRef);

  readonly tamanoPagina = 20;
  readonly hoy = fechaIso(new Date());
  readonly puedeCrear = this.autenticacion.tienePermiso('Reservaciones.Crear');
  readonly puedeModificar = this.autenticacion.tienePermiso('Reservaciones.Modificar');
  readonly puedeCancelar = this.autenticacion.tienePermiso('Reservaciones.Cancelar');
  readonly puedeVerClientes = this.autenticacion.tienePermiso('Clientes.Leer');

  readonly filtro = this.constructorFormulario.nonNullable.control('');

  readonly formularioModificar = this.constructorFormulario.group({
    fechaInicio: this.constructorFormulario.nonNullable.control('', Validators.required),
    fechaFin: this.constructorFormulario.nonNullable.control('', Validators.required),
    cantidadAdultos: this.constructorFormulario.control<number | null>(1, [Validators.required, Validators.min(1), Validators.max(20), enteroValido]),
    cantidadNinos: this.constructorFormulario.control<number | null>(0, [Validators.required, Validators.min(0), Validators.max(20), enteroValido])
  }, { validators: fechasValidas });

  readonly formularioCancelar = this.constructorFormulario.nonNullable.group({
    motivo: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(300)]]
  });

  reservaciones: IReservacion[] = [];
  estados: IEstadoReservacion[] = [];
  clientes = new Map<number, ICliente | null>();
  filtroEstado: number | null = null;
  pagina = 1;

  seleccionada: IReservacion | null = null;
  habitacionReservada: IHabitacionReservada | null = null;
  huespedes: IHuespedReservacion[] = [];
  historial: IHistorialReservacion[] = [];
  accion: 'modificar' | 'cancelar' | null = null;

  cargando = false;
  cargandoEstados = false;
  cargandoDetalle = false;
  guardando = false;
  estadosListos = false;
  error = '';
  errorLista = '';
  errorEstados = '';
  mensaje = '';

  get ocupado(): boolean {
    return this.guardando || this.cargandoDetalle;
  }

  get reservacionesVisibles(): IReservacion[] {
    const texto = this.filtro.value.trim().toLowerCase();
    return this.reservaciones.filter(reservacion =>
      (this.filtroEstado === null || reservacion.estadoReservacionId === this.filtroEstado)
      && (!texto || reservacion.codigo.toLowerCase().includes(texto) || this.nombreCliente(reservacion.clienteId).toLowerCase().includes(texto)));
  }

  get editable(): boolean {
    return !!this.seleccionada && ESTADOS_EDITABLES.includes(this.seleccionada.estadoReservacionId);
  }

  get nochesModificar(): number {
    const { fechaInicio, fechaFin } = this.formularioModificar.getRawValue();
    return contarNoches(fechaInicio, fechaFin);
  }

  /** Mensaje de capacidad según el tipo de la habitación reservada; vacío si cabe o si no se conoce el tipo. */
  get errorCapacidad(): string {
    const tipo = this.habitacionReservada?.tipo;
    const { cantidadAdultos, cantidadNinos } = this.formularioModificar.getRawValue();
    if (!tipo || cantidadAdultos === null || cantidadNinos === null) {
      return '';
    }
    if (cantidadAdultos > tipo.capacidadAdultos) {
      return `La habitación admite hasta ${tipo.capacidadAdultos} ${tipo.capacidadAdultos === 1 ? 'adulto' : 'adultos'}.`;
    }
    const total = tipo.capacidadAdultos + tipo.capacidadNinos;
    if (cantidadAdultos + cantidadNinos > total) {
      return `La habitación admite hasta ${total} personas en total.`;
    }
    return '';
  }

  ngOnInit(): void {
    this.cargarEstados();
    const reservacionId = Number(this.ruta.snapshot.queryParamMap.get('reservacion'));
    this.cargarReservaciones(1);
    if (reservacionId > 0) {
      this.seleccionar(reservacionId);
    }
  }

  cargarEstados(): void {
    if (this.cargandoEstados) {
      return;
    }
    this.cargandoEstados = true;
    this.errorEstados = '';
    this.servicio.listarEstados().pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargandoEstados = false)
    ).subscribe({
      next: estados => {
        this.estados = estados;
        this.estadosListos = true;
      },
      error: error => this.errorEstados = mensajeErrorApi(error, 'No se pudieron cargar los estados de reservación.')
    });
  }

  cargarReservaciones(pagina = this.pagina): void {
    if (this.cargando) {
      return;
    }
    this.cargando = true;
    this.errorLista = '';
    this.servicio.listar(pagina, this.tamanoPagina).pipe(
      switchMap(reservaciones => this.cargarClientes(reservaciones.map(reservacion => reservacion.clienteId))
        .pipe(map(() => reservaciones))),
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargando = false)
    ).subscribe({
      next: reservaciones => {
        this.reservaciones = reservaciones;
        this.pagina = pagina;
      },
      error: error => this.errorLista = mensajeErrorApi(error, 'No se pudieron consultar las reservaciones.')
    });
  }

  seleccionar(id: number): void {
    if (this.ocupado) {
      return;
    }
    this.limpiarAvisos();
    this.accion = null;
    this.cargandoDetalle = true;
    // Se consulta de nuevo para trabajar siempre con los montos y el estado más recientes.
    this.servicio.obtener(id).pipe(
      switchMap(reservacion => forkJoin({
        reservacion: of(reservacion),
        habitacion: this.cargarHabitacion(reservacion.id),
        huespedes: this.servicio.listarHuespedes(reservacion.id).pipe(catchError(() => of<IHuespedReservacion[]>([]))),
        historial: this.servicio.listarHistorial(reservacion.id).pipe(catchError(() => of<IHistorialReservacion[]>([]))),
        clientes: this.cargarClientes([reservacion.clienteId])
      })),
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargandoDetalle = false)
    ).subscribe({
      next: ({ reservacion, habitacion, huespedes, historial }) => {
        this.seleccionada = reservacion;
        this.habitacionReservada = habitacion;
        this.huespedes = huespedes;
        // El backend ordena del más antiguo al más reciente; se muestra primero lo último.
        this.historial = [...historial].reverse();
        this.actualizarFila(reservacion);
        // El detalle se muestra debajo de la lista; se lleva a la vista al abrirlo.
        setTimeout(() => document.getElementById('detalle-titulo')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      },
      error: error => this.error = mensajeErrorApi(error, 'No se pudieron consultar los datos de la reservación.')
    });
  }

  cerrarDetalle(): void {
    if (this.ocupado) {
      return;
    }
    this.seleccionada = null;
    this.habitacionReservada = null;
    this.huespedes = [];
    this.historial = [];
    this.accion = null;
    this.limpiarAvisos();
  }

  abrirModificar(): void {
    const reservacion = this.seleccionada;
    if (!reservacion || !this.puedeModificar || !this.editable || this.ocupado) {
      return;
    }
    this.limpiarAvisos();
    this.accion = 'modificar';
    this.formularioModificar.reset({
      fechaInicio: reservacion.fechaInicio,
      fechaFin: reservacion.fechaFin,
      cantidadAdultos: reservacion.cantidadAdultos,
      cantidadNinos: reservacion.cantidadNinos
    });
  }

  abrirCancelar(): void {
    if (!this.seleccionada || !this.puedeCancelar || !this.editable || this.ocupado) {
      return;
    }
    this.limpiarAvisos();
    this.accion = 'cancelar';
    this.formularioCancelar.reset();
  }

  cerrarAccion(): void {
    if (!this.guardando) {
      this.accion = null;
    }
  }

  guardarModificacion(): void {
    const reservacion = this.seleccionada;
    if (!reservacion || !this.puedeModificar || this.ocupado) {
      return;
    }
    this.formularioModificar.markAllAsTouched();
    this.limpiarAvisos();
    const valores = this.formularioModificar.getRawValue();
    if (this.formularioModificar.invalid || this.errorCapacidad || valores.fechaInicio < this.hoy) {
      this.error = 'Revisá las fechas y la cantidad de huéspedes antes de guardar.';
      return;
    }
    this.guardando = true;
    this.servicio.modificar({
      reservacionId: reservacion.id,
      fechaInicio: valores.fechaInicio,
      fechaFin: valores.fechaFin,
      cantidadAdultos: valores.cantidadAdultos ?? 1,
      cantidadNinos: valores.cantidadNinos ?? 0
    }).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.guardando = false)
    ).subscribe({
      next: () => {
        this.accion = null;
        this.mensaje = `La reservación ${reservacion.codigo} se modificó. El total y el anticipo se recalcularon con las nuevas fechas.`;
        this.recargarSeleccionada(reservacion.id);
      },
      error: error => this.error = this.mensajeOperacion(error, 'No se pudo modificar la reservación.',
        'La habitación no está disponible en las nuevas fechas, se superó el máximo de noches o lo abonado supera el nuevo total.')
    });
  }

  confirmarCancelacion(): void {
    const reservacion = this.seleccionada;
    if (!reservacion || !this.puedeCancelar || this.ocupado) {
      return;
    }
    this.formularioCancelar.markAllAsTouched();
    this.limpiarAvisos();
    if (this.formularioCancelar.invalid) {
      this.error = 'Indicá el motivo de la cancelación.';
      return;
    }
    this.guardando = true;
    this.servicio.cancelar(reservacion.id, this.formularioCancelar.controls.motivo.value.trim()).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.guardando = false)
    ).subscribe({
      next: () => {
        this.accion = null;
        this.mensaje = `La reservación ${reservacion.codigo} quedó cancelada y la habitación se liberó.`;
        this.recargarSeleccionada(reservacion.id);
      },
      error: error => this.error = this.mensajeOperacion(error, 'No se pudo cancelar la reservación.',
        'Solo se pueden cancelar reservaciones pendientes de pago o confirmadas.')
    });
  }

  nombreCliente(id: number): string {
    const cliente = this.clientes.get(id);
    return cliente ? `${cliente.nombres} ${cliente.apellidos}` : `Cliente #${id}`;
  }

  correoCliente(id: number): string {
    return this.clientes.get(id)?.email ?? '';
  }

  nombreEstado(id: number | null): string {
    if (id === null) {
      return 'Nueva';
    }
    const estado = this.estados.find(registro => registro.id === id);
    return estado ? nombreEstadoReservacion(estado.nombre) : `Estado #${id}`;
  }

  claseEstado(id: number): string {
    switch (id) {
      case ESTADO_RESERVACION.pendientePago: return 'estado estado-pendiente';
      case ESTADO_RESERVACION.confirmada: return 'estado estado-confirmada';
      case ESTADO_RESERVACION.enCurso: return 'estado estado-curso';
      case ESTADO_RESERVACION.cancelada: return 'estado estado-cancelada';
      default: return 'estado estado-cerrada';
    }
  }

  contarEstado(id: number): number {
    return this.reservaciones.filter(reservacion => reservacion.estadoReservacionId === id).length;
  }

  noches(reservacion: IReservacion): number {
    return contarNoches(reservacion.fechaInicio, reservacion.fechaFin);
  }

  textoHuespedes(adultos: number, ninos: number): string {
    const textoAdultos = `${adultos} ${adultos === 1 ? 'adulto' : 'adultos'}`;
    return ninos > 0 ? `${textoAdultos} · ${ninos} ${ninos === 1 ? 'niño' : 'niños'}` : textoAdultos;
  }

  /** Día de la semana abreviado en español (la aplicación no registra el idioma para DatePipe). */
  diaSemana(texto: string): string {
    return ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'][this.fecha(texto).getDay()];
  }

  /** Convierte AAAA-MM-DD en fecha local para mostrarla sin desfase de zona horaria. */
  fecha(texto: string): Date {
    const [anio, mes, dia] = texto.split('-').map(Number);
    return new Date(anio, mes - 1, dia);
  }

  campoInvalido(nombre: keyof typeof this.formularioModificar.controls): boolean {
    const campo = this.formularioModificar.controls[nombre];
    return campo.touched && campo.invalid;
  }

  get fechaInicioInvalida(): boolean {
    const campo = this.formularioModificar.controls.fechaInicio;
    return campo.touched && (campo.invalid || campo.value < this.hoy);
  }

  get fechaFinInvalida(): boolean {
    const campo = this.formularioModificar.controls.fechaFin;
    return campo.touched && (campo.invalid || this.formularioModificar.hasError('fechasInvertidas'));
  }

  get motivoInvalido(): boolean {
    const campo = this.formularioCancelar.controls.motivo;
    return campo.touched && campo.invalid;
  }

  private recargarSeleccionada(id: number): void {
    this.servicio.obtener(id).pipe(
      switchMap(reservacion => forkJoin({
        reservacion: of(reservacion),
        historial: this.servicio.listarHistorial(id).pipe(catchError(() => of<IHistorialReservacion[]>([])))
      })),
      takeUntilDestroyed(this.destruir)
    ).subscribe({
      next: ({ reservacion, historial }) => {
        if (this.seleccionada?.id === id) {
          this.seleccionada = reservacion;
          this.historial = [...historial].reverse();
        }
        this.actualizarFila(reservacion);
      },
      error: () => this.cargarReservaciones()
    });
  }

  private cargarHabitacion(reservacionId: number): Observable<IHabitacionReservada | null> {
    return this.servicio.listarHabitaciones(reservacionId).pipe(
      switchMap(habitaciones => habitaciones.length
        ? forkJoin({
          habitacion: this.habitacionesServicio.obtener(habitaciones[0].habitacionId),
          tipos: this.tiposServicio.listar().pipe(catchError(() => of<ITipoHabitacion[]>([])))
        }).pipe(map(({ habitacion, tipos }) => ({
          habitacion,
          tipo: tipos.find(tipo => tipo.id === habitacion.tipoHabitacionId) ?? null
        })))
        : of(null)),
      catchError(() => of(null))
    );
  }

  /** Busca los clientes que todavía no se conocen; sin permiso de clientes se muestran por número. */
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

  /** La API responde con un mensaje genérico ante reglas de hospedaje; se agrega una pista concreta. */
  private mensajeOperacion(error: unknown, alternativa: string, pista: string): string {
    const mensaje = mensajeErrorApi(error, alternativa);
    return mensaje.startsWith('La operación no cumple las reglas del hospedaje') ? `${alternativa} ${pista}` : mensaje;
  }

  private actualizarFila(reservacion: IReservacion): void {
    if (this.reservaciones.some(fila => fila.id === reservacion.id)) {
      this.reservaciones = this.reservaciones.map(fila => fila.id === reservacion.id ? reservacion : fila);
    }
  }

  private limpiarAvisos(): void {
    this.error = '';
    this.mensaje = '';
  }
}
