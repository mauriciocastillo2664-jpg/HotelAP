import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Observable, finalize } from 'rxjs';
import {
  AMBITOS_DESCUENTO, AmbitoDescuento, EstadoVigencia, IDescuento, NOMBRES_VIGENCIA, TipoDescuento, estadoVigencia, nombreAmbito
} from '../../modelo/administracion';
import { montoValido } from '../../modelo/finanzas';
import { fechaIso } from '../../modelo/reservacion';
import { ColonesPipe } from '../../pipes/colones.pipe';
import { PorcentajePipe } from '../../pipes/porcentaje.pipe';
import { AdministracionService } from '../../services/administracion.service';
import { mensajeErrorApi } from '../../services/respuesta-api';

const VALOR_MAXIMO = 99999999.99;

/** Filtros de la lista: por vigencia y por forma de aplicarse. */
export type FiltroDescuentos = 'todos' | 'vigentes' | 'codigo' | 'cliente' | 'inactivos';

function valorValido(grupo: AbstractControl): ValidationErrors | null {
  const valor = grupo.get('valor')?.value as number | null;
  const tipo = grupo.get('tipo')?.value as TipoDescuento;
  if (valor === null) {
    return null;
  }
  if (!montoValido(valor) || valor <= 0 || valor > VALOR_MAXIMO) {
    return { valor: true };
  }
  return tipo === 'Porcentaje' && valor > 100 ? { porcentaje: true } : null;
}

function rangoValido(grupo: AbstractControl): ValidationErrors | null {
  const inicio = grupo.get('fechaInicio')?.value as string;
  const fin = grupo.get('fechaFin')?.value as string;
  return inicio && fin && fin < inicio ? { rango: true } : null;
}

@Component({
  selector: 'app-descuentos',
  standalone: true,
  imports: [ReactiveFormsModule, ColonesPipe, PorcentajePipe],
  templateUrl: './descuentos.component.html',
  styleUrls: ['../compartido/pantalla.css', './descuentos.component.css']
})
export class DescuentosComponent implements OnInit {
  private readonly servicio = inject(AdministracionService);
  private readonly constructorFormulario = inject(FormBuilder);
  private readonly destruir = inject(DestroyRef);

  readonly ambitos = AMBITOS_DESCUENTO;
  readonly nombreAmbito = nombreAmbito;
  readonly nombresVigencia = NOMBRES_VIGENCIA;
  readonly valorMaximo = VALOR_MAXIMO;
  readonly filtros: readonly { id: FiltroDescuentos; nombre: string }[] = [
    { id: 'todos', nombre: 'Activos' },
    { id: 'vigentes', nombre: 'Vigentes hoy' },
    { id: 'codigo', nombre: 'Con código' },
    { id: 'cliente', nombre: 'Asignados al cliente' },
    { id: 'inactivos', nombre: 'Inactivos' }
  ];

  readonly busqueda = this.constructorFormulario.nonNullable.control('');
  readonly formulario = this.constructorFormulario.group({
    nombre: this.constructorFormulario.nonNullable.control('', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(60)]),
    codigo: this.constructorFormulario.nonNullable.control('', [Validators.maxLength(20), Validators.pattern(/^[A-Za-z0-9_-]*$/)]),
    tipo: this.constructorFormulario.nonNullable.control<TipoDescuento>('Porcentaje'),
    valor: this.constructorFormulario.control<number | null>(null, Validators.required),
    aplicaA: this.constructorFormulario.nonNullable.control<AmbitoDescuento>('Ambos'),
    fechaInicio: this.constructorFormulario.nonNullable.control(''),
    fechaFin: this.constructorFormulario.nonNullable.control('')
  }, { validators: [valorValido, rangoValido] });

  descuentos: IDescuento[] = [];
  filtro: FiltroDescuentos = 'todos';
  hoy = fechaIso(new Date());

  editorAbierto = false;
  seleccionado: IDescuento | null = null;
  /** Descuento que se va a desactivar o reactivar, a la espera de confirmación. */
  cambio: { descuento: IDescuento; activar: boolean } | null = null;

  cargando = false;
  guardando = false;
  errorLista = '';
  error = '';
  mensaje = '';

  get filtrados(): IDescuento[] {
    const texto = this.busqueda.value.trim().toLowerCase();
    return this.descuentos
      .filter(descuento => this.cumpleFiltro(descuento, this.filtro))
      .filter(descuento => !texto || descuento.nombre.toLowerCase().includes(texto)
        || (descuento.codigo ?? '').toLowerCase().includes(texto))
      .sort((a, b) => Number(b.activo) - Number(a.activo) || a.nombre.localeCompare(b.nombre));
  }

  get esPorcentaje(): boolean {
    return this.formulario.controls.tipo.value === 'Porcentaje';
  }

  /** Mensaje del valor: obligatorio, con dos decimales o porcentaje mayor que 100. */
  get errorValor(): string {
    const control = this.formulario.controls.valor;
    if (!control.touched) {
      return '';
    }
    if (control.hasError('required')) {
      return 'Indicá el valor del descuento.';
    }
    if (this.formulario.hasError('porcentaje')) {
      return 'Un porcentaje no puede pasar de 100.';
    }
    return this.formulario.hasError('valor') ? 'Debe ser mayor que cero y tener hasta dos decimales.' : '';
  }

  get rangoInvalido(): boolean {
    return this.formulario.hasError('rango') && this.formulario.controls.fechaFin.touched;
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
    this.servicio.listarDescuentos().pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargando = false)
    ).subscribe({
      next: descuentos => this.descuentos = descuentos,
      error: error => this.errorLista = mensajeErrorApi(error, 'No se pudieron consultar los descuentos.')
    });
  }

  contar(filtro: FiltroDescuentos): number {
    return this.descuentos.filter(descuento => this.cumpleFiltro(descuento, filtro)).length;
  }

  vigencia(descuento: IDescuento): EstadoVigencia {
    return estadoVigencia(descuento, this.hoy);
  }

  claseVigencia(estado: EstadoVigencia): string {
    return { vigente: 'estado-confirmada', programado: 'estado-curso', finalizado: 'estado-cerrada', inactivo: 'estado-cancelada' }[estado];
  }

  textoVigencia(descuento: IDescuento): string {
    const formato = (fecha: string) => fecha.split('-').reverse().join('/');
    if (descuento.fechaInicio && descuento.fechaFin) {
      return `${formato(descuento.fechaInicio)} – ${formato(descuento.fechaFin)}`;
    }
    if (descuento.fechaInicio) {
      return `Desde el ${formato(descuento.fechaInicio)}`;
    }
    return descuento.fechaFin ? `Hasta el ${formato(descuento.fechaFin)}` : 'Sin fecha límite';
  }

  // ---- Edición ----

  nuevo(): void {
    this.limpiarMensajes();
    this.cambio = null;
    this.seleccionado = null;
    this.editorAbierto = true;
    this.formulario.reset({ nombre: '', codigo: '', tipo: 'Porcentaje', valor: null, aplicaA: 'Ambos', fechaInicio: '', fechaFin: '' });
    this.enfocar();
  }

  editar(descuento: IDescuento): void {
    this.limpiarMensajes();
    this.cambio = null;
    this.seleccionado = descuento;
    this.editorAbierto = true;
    this.formulario.reset({
      nombre: descuento.nombre, codigo: descuento.codigo ?? '', tipo: descuento.tipo, valor: descuento.valor,
      aplicaA: descuento.aplicaA, fechaInicio: descuento.fechaInicio ?? '', fechaFin: descuento.fechaFin ?? ''
    });
    this.enfocar();
  }

  cerrarEditor(): void {
    if (!this.guardando) {
      this.editorAbierto = false;
      this.seleccionado = null;
    }
  }

  campoInvalido(campo: keyof typeof this.formulario.controls): boolean {
    const control = this.formulario.controls[campo];
    return control.touched && control.invalid;
  }

  /** Escribe el código en mayúsculas, como lo digita el cliente al reservar o pedir. */
  normalizarCodigo(): void {
    const control = this.formulario.controls.codigo;
    const limpio = control.value.trim().toUpperCase();
    if (limpio !== control.value) {
      control.setValue(limpio);
    }
  }

  guardar(): void {
    if (this.guardando) {
      return;
    }
    this.normalizarCodigo();
    this.formulario.markAllAsTouched();
    this.limpiarMensajes();
    if (this.formulario.invalid) {
      this.error = 'Revisá los datos del descuento.';
      return;
    }
    const valores = this.formulario.getRawValue();
    const anterior = this.seleccionado;
    const descuento: IDescuento = {
      id: anterior?.id ?? 0,
      nombre: valores.nombre.trim(),
      codigo: valores.codigo || null,
      tipo: valores.tipo,
      valor: valores.valor ?? 0,
      aplicaA: valores.aplicaA,
      fechaInicio: valores.fechaInicio || null,
      fechaFin: valores.fechaFin || null,
      activo: anterior?.activo ?? true
    };
    this.guardando = true;
    (anterior ? this.servicio.modificarDescuento(descuento) : this.servicio.crearDescuento(descuento)).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.guardando = false)
    ).subscribe({
      next: guardado => {
        this.reemplazar(guardado);
        this.editorAbierto = false;
        this.seleccionado = null;
        this.mensaje = anterior ? `Se guardaron los cambios de «${guardado.nombre}».` : `Se creó el descuento «${guardado.nombre}».`;
      },
      error: error => this.error = (error as { status?: number } | null)?.status === 409
        ? `Ya existe un descuento con el código ${descuento.codigo}.`
        : mensajeErrorApi(error, 'No se pudo guardar el descuento.')
    });
  }

  // ---- Activar y desactivar ----

  prepararCambio(descuento: IDescuento): void {
    this.limpiarMensajes();
    this.editorAbierto = false;
    this.seleccionado = null;
    this.cambio = { descuento, activar: !descuento.activo };
  }

  confirmarCambio(): void {
    const cambio = this.cambio;
    if (!cambio || this.guardando) {
      return;
    }
    this.guardando = true;
    this.limpiarMensajes();
    const peticion: Observable<unknown> = cambio.activar
      ? this.servicio.modificarDescuento({ ...cambio.descuento, activo: true })
      : this.servicio.desactivarDescuento(cambio.descuento.id);
    peticion.pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.guardando = false)
    ).subscribe({
      next: () => {
        this.reemplazar({ ...cambio.descuento, activo: cambio.activar });
        this.cambio = null;
        this.mensaje = cambio.activar
          ? `Se reactivó «${cambio.descuento.nombre}».`
          : `Se desactivó «${cambio.descuento.nombre}»: deja de aplicarse en las reservaciones y pedidos nuevos.`;
      },
      error: error => this.error = mensajeErrorApi(error, 'No se pudo cambiar el estado del descuento.')
    });
  }

  private cumpleFiltro(descuento: IDescuento, filtro: FiltroDescuentos): boolean {
    switch (filtro) {
      case 'vigentes':
        return this.vigencia(descuento) === 'vigente';
      case 'codigo':
        return descuento.activo && descuento.codigo !== null;
      case 'cliente':
        return descuento.activo && descuento.codigo === null;
      case 'inactivos':
        return !descuento.activo;
      default:
        return descuento.activo;
    }
  }

  private reemplazar(descuento: IDescuento): void {
    const existe = this.descuentos.some(fila => fila.id === descuento.id);
    this.descuentos = existe
      ? this.descuentos.map(fila => fila.id === descuento.id ? descuento : fila)
      : [...this.descuentos, descuento];
  }

  private limpiarMensajes(): void {
    this.error = '';
    this.mensaje = '';
  }

  private enfocar(): void {
    setTimeout(() => {
      document.getElementById('descuento-editor-titulo')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      document.getElementById('descuento-nombre')?.focus();
    });
  }
}
