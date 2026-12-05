import { DatePipe } from '@angular/common';
import { Component, DestroyRef, OnInit, inject, input, output } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Observable, catchError, finalize, forkJoin, map, of, switchMap } from 'rxjs';
import { ICliente } from '../../modelo/cliente';
import { ESTADO_RESERVACION, IReservacion, contarNoches, nombreEstadoReservacion } from '../../modelo/reservacion';
import { ColonesPipe } from '../../pipes/colones.pipe';
import { AutenticacionService } from '../../services/autenticacion.service';
import { ClienteService } from '../../services/cliente.service';
import { ReservacionService } from '../../services/reservacion.service';
import { mensajeErrorApi } from '../../services/respuesta-api';

const NOMBRES_ESTADO: Record<number, string> = {
  1: 'PendientePago', 2: 'Confirmada', 3: 'EnCurso', 4: 'Completada', 5: 'Cancelada'
};

/**
 * Lista de reservaciones con búsqueda, filtro por estado y paginación, para elegir sobre cuál trabajar.
 * La API no ofrece pagos ni facturas generales: las pantallas de Finanzas parten de una reservación.
 */
@Component({
  selector: 'app-selector-reservacion',
  standalone: true,
  imports: [ReactiveFormsModule, DatePipe, ColonesPipe],
  templateUrl: './selector-reservacion.component.html',
  styleUrls: ['../compartido/pantalla.css', './selector-reservacion.component.css']
})
export class SelectorReservacionComponent implements OnInit {
  private readonly reservaciones = inject(ReservacionService);
  private readonly clientesServicio = inject(ClienteService);
  private readonly autenticacion = inject(AutenticacionService);
  private readonly constructorFormulario = inject(FormBuilder);
  private readonly destruir = inject(DestroyRef);

  /** Estados que se muestran (por defecto, todos). */
  readonly estados = input<readonly number[]>([1, 2, 3, 4, 5]);
  readonly titulo = input('Reservaciones');
  readonly descripcion = input('');
  readonly accion = input('Elegir');
  readonly seleccionadaId = input<number | null>(null);
  /** Reservación que se elige sola al cargar, por ejemplo desde un enlace. */
  readonly inicialId = input<number | null>(null);
  readonly deshabilitado = input(false);
  readonly seleccion = output<IReservacion>();

  readonly tamanoPagina = 10;
  readonly puedeVerClientes = this.autenticacion.tienePermiso('Clientes.Leer');
  readonly filtro = this.constructorFormulario.nonNullable.control('');

  todas: IReservacion[] = [];
  clientes = new Map<number, ICliente | null>();
  filtroEstado: number | null = null;
  pagina = 1;
  cargando = false;
  error = '';
  private inicialAplicado = false;

  /** Reservaciones de los estados permitidos, de la más reciente a la más antigua. */
  get disponibles(): IReservacion[] {
    const permitidos = this.estados();
    return this.todas.filter(reservacion => permitidos.includes(reservacion.estadoReservacionId));
  }

  get filtradas(): IReservacion[] {
    const texto = this.filtro.value.trim().toLowerCase();
    return this.disponibles
      .filter(reservacion => this.filtroEstado === null || reservacion.estadoReservacionId === this.filtroEstado)
      .filter(reservacion => !texto || reservacion.codigo.toLowerCase().includes(texto)
        || this.nombreCliente(reservacion.clienteId).toLowerCase().includes(texto))
      .sort((a, b) => b.id - a.id);
  }

  get totalPaginas(): number {
    return Math.max(1, Math.ceil(this.filtradas.length / this.tamanoPagina));
  }

  get visibles(): IReservacion[] {
    const pagina = Math.min(this.pagina, this.totalPaginas);
    return this.filtradas.slice((pagina - 1) * this.tamanoPagina, pagina * this.tamanoPagina);
  }

  ngOnInit(): void {
    this.filtro.valueChanges.pipe(takeUntilDestroyed(this.destruir)).subscribe(() => this.pagina = 1);
    this.recargar();
  }

  recargar(): void {
    if (this.cargando) {
      return;
    }
    this.cargando = true;
    this.error = '';
    this.reservaciones.listarTodas().pipe(
      switchMap(todas => this.cargarClientes(todas
        .filter(reservacion => this.estados().includes(reservacion.estadoReservacionId))
        .map(reservacion => reservacion.clienteId)).pipe(map(() => todas))),
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargando = false)
    ).subscribe({
      next: todas => {
        this.todas = todas;
        this.aplicarInicial();
      },
      error: error => this.error = mensajeErrorApi(error, 'No se pudieron consultar las reservaciones.')
    });
  }

  /** Reemplaza una fila después de una operación, sin volver a consultar toda la lista. */
  actualizar(reservacion: IReservacion): void {
    this.todas = this.todas.map(fila => fila.id === reservacion.id ? reservacion : fila);
  }

  filtrarEstado(id: number | null): void {
    this.filtroEstado = id;
    this.pagina = 1;
  }

  elegir(reservacion: IReservacion): void {
    if (!this.deshabilitado()) {
      this.seleccion.emit(reservacion);
    }
  }

  contarEstado(id: number): number {
    return this.disponibles.filter(reservacion => reservacion.estadoReservacionId === id).length;
  }

  nombreCliente(id: number): string {
    const cliente = this.clientes.get(id);
    return cliente ? `${cliente.nombres} ${cliente.apellidos}` : `Cliente #${id}`;
  }

  nombreEstado(id: number): string {
    return nombreEstadoReservacion(NOMBRES_ESTADO[id] ?? `Estado #${id}`);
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

  noches(reservacion: IReservacion): number {
    return contarNoches(reservacion.fechaInicio, reservacion.fechaFin);
  }

  fecha(texto: string): Date {
    const [anio, mes, dia] = texto.split('-').map(Number);
    return new Date(anio, mes - 1, dia);
  }

  private aplicarInicial(): void {
    const id = this.inicialId();
    if (this.inicialAplicado || !id) {
      return;
    }
    this.inicialAplicado = true;
    const reservacion = this.disponibles.find(fila => fila.id === id);
    if (reservacion) {
      this.seleccion.emit(reservacion);
    }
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
}
