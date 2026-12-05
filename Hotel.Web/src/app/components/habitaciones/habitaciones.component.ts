import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { finalize, forkJoin, of, switchMap } from 'rxjs';
import {
  ESTADOS_CON_MOTIVO, ESTADOS_MANUALES, IAmenidad, IEstadoHabitacion, IHabitacion, IHistorialEstadoHabitacion
} from '../../modelo/habitacion';
import { ITipoHabitacion } from '../../modelo/tipo-habitacion';
import { AutenticacionService } from '../../services/autenticacion.service';
import { HabitacionService } from '../../services/habitacion.service';
import { mensajeErrorApi } from '../../services/respuesta-api';
import { TipoHabitacionService } from '../../services/tipo-habitacion.service';

/** Nombres legibles de los estados del catálogo (la base guarda "EnLimpieza", etc.). */
const NOMBRES_ESTADO: Record<string, string> = {
  EnLimpieza: 'En limpieza',
  EnMantenimiento: 'En mantenimiento'
};

function enteroValido(control: AbstractControl<number | null>): ValidationErrors | null {
  return control.value === null || Number.isInteger(control.value) ? null : { entero: true };
}

type AccionActivo = { habitacion: IHabitacion; activar: boolean };

@Component({
  selector: 'app-habitaciones',
  standalone: true,
  imports: [ReactiveFormsModule, DatePipe],
  templateUrl: './habitaciones.component.html',
  styleUrl: './habitaciones.component.css'
})
export class HabitacionesComponent implements OnInit {
  private readonly servicio = inject(HabitacionService);
  private readonly servicioTipos = inject(TipoHabitacionService);
  private readonly autenticacion = inject(AutenticacionService);
  private readonly constructorFormulario = inject(FormBuilder);
  private readonly destruir = inject(DestroyRef);

  readonly tamanoPagina = 20;
  readonly puedeEditar = this.autenticacion.tienePermiso('Habitaciones.Editar');
  readonly puedeCambiarEstado = this.autenticacion.tienePermiso('Habitaciones.CambiarEstado');
  readonly puedeVerHistorial = this.puedeCambiarEstado || this.autenticacion.tienePermiso('Auditoria.Ver');

  readonly busqueda = this.constructorFormulario.nonNullable.group({
    texto: ['', Validators.maxLength(10)]
  });

  readonly formulario = this.constructorFormulario.nonNullable.group({
    numero: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(10)]],
    piso: this.constructorFormulario.control<number | null>(1, [Validators.required, Validators.min(0), Validators.max(200), enteroValido]),
    tipoHabitacionId: [0, [Validators.required, Validators.min(1)]]
  });

  readonly formularioEstado = this.constructorFormulario.nonNullable.group({
    estadoId: [0, [Validators.required, Validators.min(1)]],
    // La API exige siempre el motivo (parámetro obligatorio de CambiarEstado), y queda en el historial.
    motivo: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(200)]]
  });

  habitaciones: IHabitacion[] = [];
  tipos: ITipoHabitacion[] = [];
  estados: IEstadoHabitacion[] = [];
  catalogoAmenidades: IAmenidad[] = [];
  amenidadesAsignadas = new Set<number>();
  historial: IHistorialEstadoHabitacion[] = [];

  seleccionado: IHabitacion | null = null;
  editorAbierto = false;
  accion: AccionActivo | null = null;
  amenidadEnCurso: number | null = null;
  pagina = 1;
  /** Texto con el que se consultó la página actual; vacío significa listado completo. */
  textoActual = '';
  /** Filtro local de la página actual; null muestra todos los estados. */
  filtroEstado: number | null = null;

  cargando = false;
  cargandoCatalogos = false;
  cargandoDetalle = false;
  cargandoAmenidades = false;
  guardando = false;
  catalogosListos = false;
  conflicto = false;
  error = '';
  errorLista = '';
  errorCatalogos = '';
  mensaje = '';

  get ocupado(): boolean {
    return this.guardando || this.cargandoDetalle;
  }

  get habitacionesVisibles(): IHabitacion[] {
    return this.filtroEstado === null
      ? this.habitaciones
      : this.habitaciones.filter(habitacion => habitacion.estadoHabitacionId === this.filtroEstado);
  }

  get estadosAsignables(): IEstadoHabitacion[] {
    return this.estados.filter(estado =>
      ESTADOS_MANUALES.includes(estado.id) && estado.id !== this.seleccionado?.estadoHabitacionId);
  }

  /** Mantenimiento y bloqueo dejan la habitación fuera de servicio. */
  get fueraDeServicio(): boolean {
    return ESTADOS_CON_MOTIVO.includes(this.formularioEstado.controls.estadoId.value);
  }

  get motivoInvalido(): boolean {
    const campo = this.formularioEstado.controls.motivo;
    return campo.touched && campo.invalid;
  }

  get estadoInvalido(): boolean {
    const campo = this.formularioEstado.controls.estadoId;
    return campo.touched && campo.invalid;
  }

  /** Con un huésped hospedado (Ocupada) el backend no permite cambiar el estado hasta el check-out. */
  get hospedada(): boolean {
    return this.seleccionado?.estadoHabitacionId === 3;
  }

  ngOnInit(): void {
    this.cargarCatalogos();
    this.cargarHabitaciones(1);
  }

  cargarCatalogos(): void {
    if (this.cargandoCatalogos) {
      return;
    }
    this.cargandoCatalogos = true;
    this.errorCatalogos = '';
    forkJoin({
      tipos: this.servicioTipos.listar(),
      estados: this.servicio.listarEstados(),
      // El catálogo completo de amenidades solo lo puede consultar quien edita habitaciones.
      amenidades: this.puedeEditar ? this.servicio.listarCatalogoAmenidades() : of<IAmenidad[]>([])
    }).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargandoCatalogos = false)
    ).subscribe({
      next: ({ tipos, estados, amenidades }) => {
        this.tipos = tipos;
        // La API los ordena por nombre; se muestran en el orden del ciclo operativo (por id).
        this.estados = [...estados].sort((a, b) => a.id - b.id);
        this.catalogoAmenidades = amenidades;
        this.catalogosListos = true;
      },
      error: error => this.errorCatalogos = mensajeErrorApi(error, 'No se pudieron cargar los tipos, estados y amenidades.')
    });
  }

  buscar(): void {
    if (this.busqueda.invalid) {
      return;
    }
    this.textoActual = this.busqueda.controls.texto.value.trim();
    this.cargarHabitaciones(1);
  }

  limpiarBusqueda(): void {
    this.busqueda.reset();
    this.textoActual = '';
    this.cargarHabitaciones(1);
  }

  cargarHabitaciones(pagina = this.pagina): void {
    if (this.cargando) {
      return;
    }
    this.cargando = true;
    this.errorLista = '';
    this.servicio.buscar(this.textoActual, pagina, this.tamanoPagina).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargando = false)
    ).subscribe({
      next: habitaciones => {
        this.habitaciones = habitaciones;
        this.pagina = pagina;
      },
      error: error => this.errorLista = mensajeErrorApi(error, 'No se pudieron consultar las habitaciones.')
    });
  }

  nuevaHabitacion(): void {
    if (!this.puedeEditar || this.ocupado || !this.catalogosListos) {
      return;
    }
    this.seleccionado = null;
    this.editorAbierto = true;
    this.limpiarAvisos();
    this.amenidadesAsignadas = new Set();
    this.historial = [];
    this.formulario.enable();
    this.formulario.reset({ numero: '', piso: 1, tipoHabitacionId: this.tipos.find(tipo => tipo.activo)?.id ?? 0 });
  }

  seleccionar(habitacion: IHabitacion): void {
    if (this.ocupado) {
      return;
    }
    this.cargandoDetalle = true;
    this.limpiarAvisos();
    // Se consulta de nuevo para trabajar siempre sobre la versión más reciente del registro.
    this.servicio.obtener(habitacion.id).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargandoDetalle = false)
    ).subscribe({
      next: datos => {
        this.mostrarDetalle(datos);
        this.actualizarFila(datos);
        this.cargarAmenidades(datos.id);
        this.cargarHistorial(datos.id);
      },
      error: error => this.error = mensajeErrorApi(error, 'No se pudieron consultar los datos de la habitación.')
    });
  }

  cerrarEditor(): void {
    if (this.ocupado) {
      return;
    }
    this.editorAbierto = false;
    this.seleccionado = null;
    this.formulario.reset();
    this.formularioEstado.reset();
    this.limpiarAvisos();
  }

  guardar(): void {
    if (!this.puedeEditar || this.ocupado || !this.catalogosListos || this.conflicto) {
      return;
    }
    this.formulario.markAllAsTouched();
    this.error = '';
    this.mensaje = '';
    if (this.formulario.invalid) {
      this.error = 'Revisá los campos marcados antes de guardar.';
      return;
    }
    const valores = this.formulario.getRawValue();
    const anterior = this.seleccionado;
    const datos: IHabitacion = {
      id: anterior?.id ?? 0,
      numero: valores.numero.trim(),
      piso: valores.piso ?? 0,
      tipoHabitacionId: valores.tipoHabitacionId,
      // El estado operativo no se edita aquí: se conserva el que ya tenía la habitación.
      estadoHabitacionId: anterior?.estadoHabitacionId ?? 1,
      activo: anterior?.activo ?? true,
      rowVersion: anterior?.rowVersion ?? ''
    };
    const solicitud = anterior ? this.servicio.modificar(datos) : this.servicio.insertar(datos);

    this.guardando = true;
    solicitud.pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.guardando = false)
    ).subscribe({
      next: habitacion => {
        this.mostrarDetalle(habitacion);
        this.actualizarFila(habitacion);
        if (!anterior) {
          this.amenidadesAsignadas = new Set();
          this.cargarHistorial(habitacion.id);
        }
        this.mensaje = anterior
          ? 'Los datos de la habitación se guardaron correctamente.'
          : 'La habitación se registró disponible. Ya podés asignarle sus amenidades.';
      },
      error: error => {
        this.error = mensajeErrorApi(error, 'No se pudo guardar la habitación.');
        // Un 409 al editar puede ser versión antigua, número repetido o reservas vigentes: se pide recargar.
        this.conflicto = error instanceof HttpErrorResponse && error.status === 409 && !!anterior;
      }
    });
  }

  alternarAmenidad(amenidad: IAmenidad): void {
    const habitacion = this.seleccionado;
    if (!habitacion || !this.puedeEditar || !habitacion.activo || this.amenidadEnCurso !== null || this.guardando) {
      return;
    }
    const asignada = this.amenidadesAsignadas.has(amenidad.id);
    const solicitud = asignada
      ? this.servicio.quitarAmenidad(habitacion.id, amenidad.id)
      : this.servicio.asignarAmenidad(habitacion.id, amenidad.id);
    this.limpiarAvisos();
    this.amenidadEnCurso = amenidad.id;
    solicitud.pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.amenidadEnCurso = null)
    ).subscribe({
      next: () => {
        const nuevas = new Set(this.amenidadesAsignadas);
        if (asignada) {
          nuevas.delete(amenidad.id);
        } else {
          nuevas.add(amenidad.id);
        }
        this.amenidadesAsignadas = nuevas;
        this.mensaje = asignada
          ? `Se quitó “${amenidad.nombre}” de la habitación ${habitacion.numero}.`
          : `Se agregó “${amenidad.nombre}” a la habitación ${habitacion.numero}.`;
      },
      error: error => this.error = mensajeErrorApi(error, 'No se pudo actualizar la amenidad.')
    });
  }

  cambiarEstado(): void {
    const habitacion = this.seleccionado;
    if (!habitacion || !this.puedeCambiarEstado || this.ocupado) {
      return;
    }
    this.formularioEstado.markAllAsTouched();
    this.limpiarAvisos();
    if (this.formularioEstado.invalid) {
      this.error = this.formularioEstado.controls.estadoId.invalid
        ? 'Seleccioná el nuevo estado de la habitación.'
        : 'Indicá el motivo del cambio de estado.';
      return;
    }
    const { estadoId, motivo } = this.formularioEstado.getRawValue();
    this.guardando = true;
    this.servicio.cambiarEstado(habitacion.id, estadoId, motivo.trim()).pipe(
      switchMap(() => this.servicio.obtener(habitacion.id)),
      takeUntilDestroyed(this.destruir),
      finalize(() => this.guardando = false)
    ).subscribe({
      next: actualizada => {
        this.mostrarDetalle(actualizada);
        this.actualizarFila(actualizada);
        this.cargarHistorial(actualizada.id);
        this.mensaje = `La habitación ${actualizada.numero} quedó ${this.nombreEstado(actualizada.estadoHabitacionId).toLowerCase()}.`
          + (ESTADOS_CON_MOTIVO.includes(estadoId)
            ? ' Revisá si tenía reservaciones próximas para reubicarlas en otra habitación.'
            : '');
      },
      error: error => this.error = mensajeErrorApi(error, 'No se pudo cambiar el estado de la habitación.')
    });
  }

  prepararActivo(habitacion: IHabitacion): void {
    if (!this.puedeEditar || this.ocupado) {
      return;
    }
    this.limpiarAvisos();
    this.accion = { habitacion, activar: !habitacion.activo };
  }

  confirmarActivo(): void {
    if (this.ocupado || !this.accion) {
      return;
    }
    const { habitacion, activar } = this.accion;
    // Reactivar se hace modificando el registro con su versión actual; desactivar usa la eliminación lógica.
    const solicitud = activar
      ? this.servicio.obtener(habitacion.id).pipe(switchMap(actual => this.servicio.modificar({ ...actual, activo: true })))
      : this.servicio.desactivar(habitacion.id).pipe(switchMap(() => this.servicio.obtener(habitacion.id)));
    this.guardando = true;
    solicitud.pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.guardando = false)
    ).subscribe({
      next: actualizada => {
        this.accion = null;
        this.actualizarFila(actualizada);
        if (this.seleccionado?.id === actualizada.id) {
          this.mostrarDetalle(actualizada);
        }
        this.mensaje = activar
          ? `La habitación ${actualizada.numero} está activa otra vez.`
          : `La habitación ${actualizada.numero} quedó inactiva. No se borró y podés reactivarla cuando quieras.`;
      },
      error: error => {
        this.accion = null;
        this.error = mensajeErrorApi(error, 'No se pudo cambiar la habitación.');
      }
    });
  }

  nombreTipo(id: number): string {
    return this.tipos.find(tipo => tipo.id === id)?.nombre ?? '';
  }

  nombreEstado(id: number | null): string {
    if (id === null) {
      return 'Sin estado previo';
    }
    const nombre = this.estados.find(estado => estado.id === id)?.nombre ?? '';
    return NOMBRES_ESTADO[nombre] ?? nombre;
  }

  claseEstado(id: number): string {
    switch (id) {
      case 1: return 'estado estado-disponible';
      case 2:
      case 3: return 'estado estado-ocupada';
      case 4: return 'estado estado-limpieza';
      default: return 'estado estado-fuera';
    }
  }

  contarEstado(id: number): number {
    return this.habitaciones.filter(habitacion => habitacion.estadoHabitacionId === id).length;
  }

  campoInvalido(nombre: keyof typeof this.formulario.controls): boolean {
    const campo = this.formulario.controls[nombre];
    return campo.touched && campo.invalid;
  }

  private cargarAmenidades(id: number): void {
    this.cargandoAmenidades = true;
    this.servicio.listarAmenidades(id).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargandoAmenidades = false)
    ).subscribe({
      next: amenidades => {
        if (this.seleccionado?.id !== id) {
          return;
        }
        this.amenidadesAsignadas = new Set(amenidades.map(amenidad => amenidad.id));
        // Quien no edita no tiene el catálogo completo: se muestran solo las asignadas.
        if (!this.puedeEditar) {
          this.catalogoAmenidades = amenidades;
        }
      },
      error: error => this.error = mensajeErrorApi(error, 'No se pudieron consultar las amenidades de la habitación.')
    });
  }

  private cargarHistorial(id: number): void {
    if (!this.puedeVerHistorial) {
      return;
    }
    this.servicio.listarHistorial(id).pipe(takeUntilDestroyed(this.destruir)).subscribe({
      // El backend ordena del más antiguo al más reciente; se muestra primero lo último.
      next: historial => {
        if (this.seleccionado?.id === id) {
          this.historial = [...historial].reverse();
        }
      },
      error: () => this.historial = []
    });
  }

  private mostrarDetalle(habitacion: IHabitacion): void {
    if (this.seleccionado?.id !== habitacion.id) {
      this.amenidadesAsignadas = new Set();
      this.historial = [];
    }
    this.seleccionado = habitacion;
    this.editorAbierto = true;
    this.conflicto = false;
    this.formulario.reset({
      numero: habitacion.numero,
      piso: habitacion.piso,
      tipoHabitacionId: habitacion.tipoHabitacionId
    });
    if (this.puedeEditar) {
      this.formulario.enable();
    } else {
      this.formulario.disable();
    }
    this.formularioEstado.reset();
  }

  private actualizarFila(habitacion: IHabitacion): void {
    if (this.habitaciones.some(fila => fila.id === habitacion.id)) {
      this.habitaciones = this.habitaciones.map(fila => fila.id === habitacion.id ? habitacion : fila);
    } else if (this.habitaciones.length < this.tamanoPagina) {
      this.habitaciones = [...this.habitaciones, habitacion];
    }
  }

  private limpiarAvisos(): void {
    this.error = '';
    this.mensaje = '';
    this.conflicto = false;
    this.accion = null;
  }
}
