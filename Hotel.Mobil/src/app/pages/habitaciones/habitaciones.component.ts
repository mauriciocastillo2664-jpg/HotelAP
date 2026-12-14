import { DatePipe } from '@angular/common';
import { Component, DestroyRef, ElementRef, OnInit, ViewChild, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { Subscription, filter, finalize, fromEvent, merge, timer } from 'rxjs';
import { FotoHabitacionComponent } from '../../components/foto-habitacion/foto-habitacion.component';
import { GaleriaHabitacionComponent } from '../../components/galeria-habitacion/galeria-habitacion.component';
import { IConsultaCatalogo, IDetalleHabitacionCatalogo, IFiltrosCatalogo, IHabitacionCatalogo, IPaginaCatalogo } from '../../models/catalogo-habitaciones';
import { contarNoches, sumarDias } from '../../models/reservacion';
import { ColonesPipe } from '../../pipes/colones.pipe';
import { CatalogoHabitacionesService } from '../../services/catalogo-habitaciones.service';
import { ConectividadService } from '../../services/conectividad.service';
import { FotosHabitacionesService } from '../../services/fotos-habitaciones.service';
import { mensajeErrorApi } from '../../services/respuesta-api';

function entero(control: AbstractControl): ValidationErrors | null {
  return control.value === null || Number.isInteger(control.value) ? null : { entero: true };
}

@Component({
  standalone: true,
  imports: [ReactiveFormsModule, DatePipe, ColonesPipe, FotoHabitacionComponent, GaleriaHabitacionComponent],
  templateUrl: './habitaciones.component.html',
  styleUrl: './habitaciones.component.css'
})
export class HabitacionesComponent implements OnInit {
  private readonly servicio = inject(CatalogoHabitacionesService);
  private readonly router = inject(Router);
  private readonly destruir = inject(DestroyRef);
  readonly conectividad = inject(ConectividadService);
  readonly fotos = inject(FotosHabitacionesService);
  @ViewChild('dialogoDetalle', { static: true }) private dialogo!: ElementRef<HTMLDialogElement>;
  private consultaDetalle: Subscription | null = null;
  readonly hoy = new Date(Date.now() - 6 * 3600000).toISOString().slice(0, 10);
  readonly formulario = inject(FormBuilder).group({
    fechaInicio: [sumarDias(this.hoy, 1), Validators.required],
    fechaFin: [sumarDias(this.hoy, 2), Validators.required],
    cantidadAdultos: [1, [Validators.required, Validators.min(1), Validators.max(20), entero]],
    cantidadNinos: [0, [Validators.required, Validators.min(0), Validators.max(20), entero]],
    tipoHabitacionId: [null as number | null],
    precioMinimo: [null as number | null, Validators.min(0)],
    precioMaximo: [null as number | null, Validators.min(0)],
    orden: ['tarifa-asc' as IConsultaCatalogo['orden'], Validators.required]
  });
  filtros: IFiltrosCatalogo | null = null;
  amenidadesSeleccionadas: number[] = [];
  consultaAplicada: IConsultaCatalogo | null = null;
  resultado: IPaginaCatalogo | null = null;
  filtrosAbiertos = window.innerWidth >= 900;
  cargandoFiltros = false;
  cargando = false;
  error = '';
  actualizado: Date | null = null;
  seleccionada: IHabitacionCatalogo | null = null;
  detalle: IDetalleHabitacionCatalogo | null = null;
  cargandoDetalle = false;
  errorDetalle = '';

  get totalPaginas(): number
  {
      return this.resultado ? Math.max(1, Math.ceil(this.resultado.totalRegistros / this.resultado.tamanoPagina)) : 1;
  }

  ngOnInit(): void
  {
      this.cargarFiltros();
      merge(timer(15000, 15000), fromEvent(document, 'visibilitychange'), fromEvent(window, 'online'))
        .pipe(
          filter(() => document.visibilityState === 'visible' && this.conectividad.enLinea()),
          takeUntilDestroyed(this.destruir)
        )
        .subscribe(() => this.cargarPagina(this.resultado?.pagina ?? 1, true));
  }

  get filtrosPendientes(): boolean {
    const consulta = this.consultaAplicada;
    if (!consulta) {
      return false;
    }
    const datos = this.formulario.getRawValue();
    return datos.fechaInicio !== consulta.fechaInicio
      || datos.fechaFin !== consulta.fechaFin
      || datos.cantidadAdultos !== consulta.cantidadAdultos
      || datos.cantidadNinos !== consulta.cantidadNinos
      || datos.tipoHabitacionId !== consulta.tipoHabitacionId
      || datos.precioMinimo !== consulta.precioMinimo
      || datos.precioMaximo !== consulta.precioMaximo
      || datos.orden !== consulta.orden
      || this.amenidadesSeleccionadas.length !== consulta.amenidadIds.length
      || this.amenidadesSeleccionadas.some(id => !consulta.amenidadIds.includes(id));
  }

  get nochesSeleccionadas(): number {
    const datos = this.formulario.getRawValue();
    return contarNoches(datos.fechaInicio || '', datos.fechaFin || '');
  }

  acompanantes(capacidad: number): string {
    if (capacidad === 1) {
      return 'Solo un adulto (titular). No admite otro adulto.';
    }
    return capacidad === 2
      ? 'Admite al titular y un acompañante adulto.'
      : 'Admite al titular y hasta ' + (capacidad - 1) + ' acompañantes adultos.';
  }

  cargarFiltros(): void {
    if (this.cargandoFiltros || !this.conectividad.enLinea())
    {
        return;
    }
    this.cargandoFiltros = true;
    this.error = '';
    this.servicio.filtros().pipe(takeUntilDestroyed(this.destruir), finalize(() => this.cargandoFiltros = false)).subscribe({
      next: filtros => { this.filtros = filtros; this.buscar(); },
      error: error => this.error = mensajeErrorApi(error, 'No se pudieron cargar los filtros del hotel.')
    });
  }

  cambiarAmenidad(id: number, evento: Event): void {
    const seleccionado = (evento.target as HTMLInputElement).checked;
    this.amenidadesSeleccionadas = seleccionado ? [...this.amenidadesSeleccionadas, id] : this.amenidadesSeleccionadas.filter(actual => actual !== id);
  }

  buscar(): void {
    if (this.cargando || !this.filtros || !this.conectividad.enLinea())
    {
        return;
    }
    this.formulario.markAllAsTouched();
    const datos = this.formulario.getRawValue();
    const noches = contarNoches(datos.fechaInicio || '', datos.fechaFin || '');
    if (this.formulario.invalid || !datos.fechaInicio || !datos.fechaFin || datos.fechaInicio < this.hoy
        || noches < 1 || noches > this.filtros.maximoNoches
        || (datos.precioMinimo !== null && datos.precioMaximo !== null && datos.precioMinimo > datos.precioMaximo)) {
      this.error = `Revisá las fechas (hasta ${this.filtros.maximoNoches} noches), los huéspedes y el rango de precios.`;
      this.filtrosAbiertos = true;
      return;
    }
    this.actualizado = null;
    this.consultaAplicada = {
      fechaInicio: datos.fechaInicio, fechaFin: datos.fechaFin,
      cantidadAdultos: datos.cantidadAdultos!, cantidadNinos: datos.cantidadNinos!, tipoHabitacionId: datos.tipoHabitacionId,
      precioMinimo: datos.precioMinimo, precioMaximo: datos.precioMaximo,
      amenidadIds: [...this.amenidadesSeleccionadas], orden: datos.orden!
    };
    this.cargarPagina(1);
  }

  cargarPagina(pagina: number, enSegundoPlano = false): void {
    if (this.filtrosPendientes || !this.consultaAplicada || this.cargando || !this.conectividad.enLinea())
    {
        return;
    }
    this.cargando = true;
    this.error = '';
    if (!enSegundoPlano) {
      this.resultado = null;
    }
    this.servicio.buscar(this.consultaAplicada, pagina).pipe(takeUntilDestroyed(this.destruir), finalize(() => this.cargando = false)).subscribe({
      next: resultado => {
        this.resultado = resultado;
        this.actualizado = new Date();
      },
      error: error => this.error = mensajeErrorApi(error, 'No se pudo consultar la disponibilidad.')
    });
  }

  limpiarFiltros(): void {
    if (this.cargando)
    {
        return;
    }
    this.formulario.patchValue({ tipoHabitacionId: null, precioMinimo: null, precioMaximo: null, orden: 'tarifa-asc' });
    this.amenidadesSeleccionadas = [];
    this.buscar();
  }

  abrirDetalle(habitacion: IHabitacionCatalogo): void {
    this.consultaDetalle?.unsubscribe();
    this.seleccionada = habitacion;
    this.detalle = null;
    this.errorDetalle = '';
    this.cargandoDetalle = true;
    if (!this.dialogo.nativeElement.open)
    {
        this.dialogo.nativeElement.showModal();
    }
    this.consultaDetalle = this.servicio.detalle(habitacion.id).pipe(takeUntilDestroyed(this.destruir), finalize(() => this.cargandoDetalle = false)).subscribe({
      next: detalle => this.detalle = detalle,
      error: error => this.errorDetalle = mensajeErrorApi(error, 'No se pudieron cargar las fotografías.')
    });
  }

  cerrarDetalle(): void
  {
      this.dialogo.nativeElement.close();
  }

  alCerrarDetalle(): void {
    this.consultaDetalle?.unsubscribe();
    this.seleccionada = null;
    this.detalle = null;
  }

  reservar(habitacion: IHabitacionCatalogo): void {
    if (this.filtrosPendientes || !this.consultaAplicada || !this.conectividad.enLinea())
    {
        return;
    }
    if (this.dialogo.nativeElement.open)
    {
        this.cerrarDetalle();
    }
    void this.router.navigate(['/reservar'], { queryParams: {
      habitacion: habitacion.id, fechaInicio: this.consultaAplicada.fechaInicio, fechaFin: this.consultaAplicada.fechaFin,
      adultos: this.consultaAplicada.cantidadAdultos, ninos: this.consultaAplicada.cantidadNinos
    } });
  }
}
