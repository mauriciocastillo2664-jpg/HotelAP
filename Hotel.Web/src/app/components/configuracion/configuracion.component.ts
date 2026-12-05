import { DatePipe } from '@angular/common';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Observable, finalize, forkJoin } from 'rxjs';
import {
  EstadoVigencia, GRUPOS_PARAMETROS, IParametro, ITemporada, NOMBRES_VIGENCIA, definicionParametro, estadoVigencia,
  temporadasTraslapadas, validarValorParametro, valorLegible
} from '../../modelo/administracion';
import { montoValido } from '../../modelo/finanzas';
import { fechaIso } from '../../modelo/reservacion';
import { PorcentajePipe } from '../../pipes/porcentaje.pipe';
import { AdministracionService } from '../../services/administracion.service';
import { mensajeErrorApi } from '../../services/respuesta-api';

function conDosDecimales(control: AbstractControl<number | null>): ValidationErrors | null {
  return control.value === null || montoValido(control.value) ? null : { decimales: true };
}

/** La fecha final no puede quedar antes de la inicial (la final está incluida). */
function rangoValido(grupo: AbstractControl): ValidationErrors | null {
  const inicio = grupo.get('fechaInicio')?.value as string;
  const fin = grupo.get('fechaFin')?.value as string;
  return inicio && fin && fin < inicio ? { rango: true } : null;
}

interface IGrupoParametros {
  nombre: string;
  parametros: IParametro[];
}

@Component({
  selector: 'app-configuracion',
  standalone: true,
  imports: [ReactiveFormsModule, DatePipe, PorcentajePipe],
  templateUrl: './configuracion.component.html',
  styleUrls: ['../compartido/pantalla.css', './configuracion.component.css']
})
export class ConfiguracionComponent implements OnInit {
  private readonly servicio = inject(AdministracionService);
  private readonly constructorFormulario = inject(FormBuilder);
  private readonly destruir = inject(DestroyRef);

  readonly definicion = definicionParametro;
  readonly valorLegible = valorLegible;
  readonly nombresVigencia = NOMBRES_VIGENCIA;

  parametros: IParametro[] = [];
  temporadas: ITemporada[] = [];
  /** Hoy en formato AAAA-MM-DD; se puede reemplazar en las pruebas. */
  hoy = fechaIso(new Date());

  cargando = false;
  errorLista = '';

  // ---- Edición de un parámetro ----
  editandoParametro: IParametro | null = null;
  readonly formularioParametro = this.constructorFormulario.nonNullable.group({ valor: '' });
  errorParametro = '';
  guardandoParametro = false;
  mensajeParametros = '';

  // ---- Temporadas ----
  readonly formularioTemporada = this.constructorFormulario.group({
    nombre: this.constructorFormulario.nonNullable.control('', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(60)]),
    fechaInicio: this.constructorFormulario.nonNullable.control('', Validators.required),
    fechaFin: this.constructorFormulario.nonNullable.control('', Validators.required),
    porcentajeRecargo: this.constructorFormulario.control<number | null>(null, [
      Validators.required, Validators.min(0), Validators.max(999.99), conDosDecimales
    ])
  }, { validators: rangoValido });

  editorTemporadaAbierto = false;
  temporadaEditada: ITemporada | null = null;
  /** Temporada que se va a desactivar o reactivar, a la espera de confirmación. */
  cambioTemporada: { temporada: ITemporada; activar: boolean } | null = null;
  mostrarFinalizadas = false;
  guardandoTemporada = false;
  errorTemporada = '';
  mensajeTemporada = '';

  get grupos(): IGrupoParametros[] {
    return GRUPOS_PARAMETROS
      .map(nombre => ({ nombre, parametros: this.parametros.filter(parametro => this.definicion(parametro).grupo === nombre) }))
      .filter(grupo => grupo.parametros.length > 0);
  }

  get temporadasVisibles(): ITemporada[] {
    return this.temporadas
      .filter(temporada => this.mostrarFinalizadas || !['finalizado', 'inactivo'].includes(this.vigencia(temporada)))
      .sort((a, b) => a.fechaInicio.localeCompare(b.fechaInicio) || a.nombre.localeCompare(b.nombre));
  }

  get temporadasOcultas(): number {
    return this.temporadas.length - this.temporadas
      .filter(temporada => !['finalizado', 'inactivo'].includes(this.vigencia(temporada))).length;
  }

  /** Temporada activa que aplica hoy, si la hay (si se traslapan, gana el recargo mayor). */
  get temporadaActual(): ITemporada | null {
    return this.temporadas
      .filter(temporada => this.vigencia(temporada) === 'vigente')
      .sort((a, b) => b.porcentajeRecargo - a.porcentajeRecargo)[0] ?? null;
  }

  /** Aviso cuando las fechas del formulario se cruzan con otra temporada activa. */
  get traslapes(): ITemporada[] {
    const { fechaInicio, fechaFin } = this.formularioTemporada.getRawValue();
    if (!fechaInicio || !fechaFin || fechaFin < fechaInicio) {
      return [];
    }
    return temporadasTraslapadas({ id: this.temporadaEditada?.id ?? 0, fechaInicio, fechaFin }, this.temporadas);
  }

  get noches(): number {
    const { fechaInicio, fechaFin } = this.formularioTemporada.getRawValue();
    if (!fechaInicio || !fechaFin || fechaFin < fechaInicio) {
      return 0;
    }
    const dias = (Date.parse(`${fechaFin}T00:00:00Z`) - Date.parse(`${fechaInicio}T00:00:00Z`)) / 86400000;
    return Math.round(dias) + 1;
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
    forkJoin({ parametros: this.servicio.listarParametros(), temporadas: this.servicio.listarTemporadas() }).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargando = false)
    ).subscribe({
      next: ({ parametros, temporadas }) => {
        this.parametros = parametros;
        this.temporadas = temporadas;
      },
      error: error => this.errorLista = mensajeErrorApi(error, 'No se pudo consultar la configuración.')
    });
  }

  vigencia(temporada: ITemporada): EstadoVigencia {
    return estadoVigencia(temporada, this.hoy);
  }

  claseVigencia(estado: EstadoVigencia): string {
    return { vigente: 'estado-confirmada', programado: 'estado-curso', finalizado: 'estado-cerrada', inactivo: 'estado-cancelada' }[estado];
  }

  // ---- Parámetros ----

  editarParametro(parametro: IParametro): void {
    if (this.guardandoParametro) {
      return;
    }
    this.editandoParametro = parametro;
    this.formularioParametro.setValue({ valor: parametro.valor });
    this.errorParametro = '';
    this.mensajeParametros = '';
    setTimeout(() => document.getElementById(`parametro-${parametro.id}`)?.focus());
  }

  cancelarParametro(): void {
    if (!this.guardandoParametro) {
      this.editandoParametro = null;
      this.errorParametro = '';
    }
  }

  tipoCampo(parametro: IParametro): string {
    if (parametro.tipoDato === 'Hora') {
      return 'time';
    }
    if (parametro.tipoDato === 'Texto') {
      return this.definicion(parametro).esCorreo ? 'email' : 'text';
    }
    return 'text';
  }

  guardarParametro(): void {
    const parametro = this.editandoParametro;
    if (!parametro || this.guardandoParametro) {
      return;
    }
    const valor = this.formularioParametro.controls.valor.value.trim();
    this.errorParametro = validarValorParametro(parametro, valor);
    if (this.errorParametro) {
      return;
    }
    if (valor === parametro.valor) {
      this.editandoParametro = null;
      return;
    }
    this.guardandoParametro = true;
    this.servicio.modificarParametro({ ...parametro, valor }).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.guardandoParametro = false)
    ).subscribe({
      next: guardado => {
        this.parametros = this.parametros.map(fila => fila.id === guardado.id ? guardado : fila);
        this.editandoParametro = null;
        this.mensajeParametros = `«${this.definicion(guardado).etiqueta}» ahora es ${this.valorLegible(guardado)}. Se aplica a las operaciones nuevas.`;
      },
      error: error => this.errorParametro = mensajeErrorApi(error, 'No se pudo guardar el valor.')
    });
  }

  // ---- Temporadas ----

  nuevaTemporada(): void {
    this.limpiarTemporada();
    this.temporadaEditada = null;
    this.editorTemporadaAbierto = true;
    this.formularioTemporada.reset({ nombre: '', fechaInicio: '', fechaFin: '', porcentajeRecargo: null });
    this.enfocar('temporada-editor-titulo');
  }

  editarTemporada(temporada: ITemporada): void {
    this.limpiarTemporada();
    this.temporadaEditada = temporada;
    this.editorTemporadaAbierto = true;
    this.formularioTemporada.reset({
      nombre: temporada.nombre, fechaInicio: temporada.fechaInicio, fechaFin: temporada.fechaFin,
      porcentajeRecargo: temporada.porcentajeRecargo
    });
    this.enfocar('temporada-editor-titulo');
  }

  cerrarEditorTemporada(): void {
    if (!this.guardandoTemporada) {
      this.editorTemporadaAbierto = false;
      this.temporadaEditada = null;
    }
  }

  campoTemporadaInvalido(campo: keyof typeof this.formularioTemporada.controls): boolean {
    const control = this.formularioTemporada.controls[campo];
    return control.touched && control.invalid;
  }

  get rangoInvalido(): boolean {
    return this.formularioTemporada.hasError('rango') && this.formularioTemporada.controls.fechaFin.touched;
  }

  guardarTemporada(): void {
    if (this.guardandoTemporada) {
      return;
    }
    this.formularioTemporada.markAllAsTouched();
    this.limpiarTemporada();
    if (this.formularioTemporada.invalid) {
      this.errorTemporada = 'Revisá los datos de la temporada.';
      return;
    }
    const valores = this.formularioTemporada.getRawValue();
    const anterior = this.temporadaEditada;
    const temporada: ITemporada = {
      id: anterior?.id ?? 0,
      nombre: valores.nombre.trim(),
      fechaInicio: valores.fechaInicio,
      fechaFin: valores.fechaFin,
      porcentajeRecargo: valores.porcentajeRecargo ?? 0,
      activo: anterior?.activo ?? true
    };
    this.guardandoTemporada = true;
    (anterior ? this.servicio.modificarTemporada(temporada) : this.servicio.crearTemporada(temporada)).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.guardandoTemporada = false)
    ).subscribe({
      next: guardada => {
        this.reemplazarTemporada(guardada);
        this.editorTemporadaAbierto = false;
        this.temporadaEditada = null;
        this.mensajeTemporada = anterior
          ? `Se guardaron los cambios de «${guardada.nombre}».`
          : `Se creó la temporada «${guardada.nombre}». Las reservaciones nuevas en esas fechas pagan el recargo.`;
      },
      error: error => this.errorTemporada = mensajeErrorApi(error, 'No se pudo guardar la temporada.')
    });
  }

  prepararCambioTemporada(temporada: ITemporada): void {
    this.limpiarTemporada();
    this.cambioTemporada = { temporada, activar: !temporada.activo };
  }

  confirmarCambioTemporada(): void {
    const cambio = this.cambioTemporada;
    if (!cambio || this.guardandoTemporada) {
      return;
    }
    this.guardandoTemporada = true;
    this.limpiarTemporada();
    const peticion: Observable<unknown> = cambio.activar
      ? this.servicio.modificarTemporada({ ...cambio.temporada, activo: true })
      : this.servicio.desactivarTemporada(cambio.temporada.id);
    peticion.pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.guardandoTemporada = false)
    ).subscribe({
      next: () => {
        this.reemplazarTemporada({ ...cambio.temporada, activo: cambio.activar });
        this.cambioTemporada = null;
        this.mensajeTemporada = cambio.activar
          ? `Se reactivó «${cambio.temporada.nombre}».`
          : `Se desactivó «${cambio.temporada.nombre}»: ya no suma recargo a las reservaciones nuevas.`;
      },
      error: error => this.errorTemporada = mensajeErrorApi(error, 'No se pudo cambiar el estado de la temporada.')
    });
  }

  private reemplazarTemporada(temporada: ITemporada): void {
    const existe = this.temporadas.some(fila => fila.id === temporada.id);
    this.temporadas = existe
      ? this.temporadas.map(fila => fila.id === temporada.id ? temporada : fila)
      : [...this.temporadas, temporada];
  }

  private limpiarTemporada(): void {
    this.errorTemporada = '';
    this.mensajeTemporada = '';
  }

  private enfocar(id: string): void {
    setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }
}
