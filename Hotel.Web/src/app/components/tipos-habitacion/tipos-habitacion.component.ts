import { Component, DestroyRef, ElementRef, OnInit, ViewChild, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { finalize, switchMap } from 'rxjs';
import { ITipoHabitacion } from '../../modelo/tipo-habitacion';
import { ColonesPipe } from '../../pipes/colones.pipe';
import { mensajeErrorApi } from '../../services/respuesta-api';
import { TipoHabitacionService } from '../../services/tipo-habitacion.service';

// máximo de DECIMAL(10,2)
const MONTO_MAXIMO = 99999999.99;

function enteroValido(control: AbstractControl<number | null>): ValidationErrors | null {
  return control.value === null || Number.isInteger(control.value) ? null : { entero: true };
}

function dosDecimales(control: AbstractControl<number | null>): ValidationErrors | null {
  return control.value === null || /^\d+(\.\d{1,2})?$/.test(String(control.value)) ? null : { decimales: true };
}

function personasDentroDeCapacidad(grupo: AbstractControl): ValidationErrors | null {
  const adultos = grupo.get('capacidadAdultos')?.value ?? 0;
  const ninos = grupo.get('capacidadNinos')?.value ?? 0;
  const incluidas = grupo.get('personasIncluidas')?.value ?? 0;
  return incluidas > adultos + ninos ? { excedeCapacidad: true } : null;
}

type AccionEstado = { tipo: ITipoHabitacion; activar: boolean };

@Component({
  selector: 'app-tipos-habitacion',
  standalone: true,
  imports: [ReactiveFormsModule, ColonesPipe],
  templateUrl: './tipos-habitacion.component.html',
  styleUrl: './tipos-habitacion.component.css'
})
export class TiposHabitacionComponent implements OnInit {
  private readonly servicio = inject(TipoHabitacionService);
  private readonly constructorFormulario = inject(FormBuilder);
  private readonly destruir = inject(DestroyRef);

  readonly montoMaximo = MONTO_MAXIMO;
  readonly formulario = this.constructorFormulario.group({
    nombre: this.constructorFormulario.nonNullable.control('', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(50)]),
    descripcion: this.constructorFormulario.nonNullable.control('', Validators.maxLength(300)),
    capacidadAdultos: this.constructorFormulario.control<number | null>(2, [Validators.required, Validators.min(1), Validators.max(20), enteroValido]),
    capacidadNinos: this.constructorFormulario.control<number | null>(0, [Validators.required, Validators.min(0), Validators.max(20), enteroValido]),
    personasIncluidas: this.constructorFormulario.control<number | null>(2, [Validators.required, Validators.min(1), enteroValido]),
    precioBasePorNoche: this.constructorFormulario.control<number | null>(null, [Validators.required, Validators.min(0.01), Validators.max(MONTO_MAXIMO), dosDecimales]),
    cargoPersonaAdicional: this.constructorFormulario.control<number | null>(0, [Validators.required, Validators.min(0), Validators.max(MONTO_MAXIMO), dosDecimales])
  }, { validators: personasDentroDeCapacidad });

  tipos: ITipoHabitacion[] = [];
  seleccionado: ITipoHabitacion | null = null;
  editorAbierto = false;
  accion: AccionEstado | null = null;
  cargando = false;
  guardando = false;
  error = '';
  errorLista = '';
  mensaje = '';

  ngOnInit(): void {
    this.cargarTipos();
  }

  cargarTipos(): void {
    if (this.cargando) {
      return;
    }
    this.cargando = true;
    this.errorLista = '';
    this.servicio.listar().pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargando = false)
    ).subscribe({
      next: tipos => this.tipos = tipos,
      error: error => this.errorLista = mensajeErrorApi(error, 'No se pudieron consultar los tipos de habitación.')
    });
  }

  nuevoTipo(): void {
    if (this.guardando) {
      return;
    }
    this.seleccionado = null;
    this.editorAbierto = true;
    this.limpiarAvisos();
    this.formulario.reset({
      nombre: '', descripcion: '', capacidadAdultos: 2, capacidadNinos: 0,
      personasIncluidas: 2, precioBasePorNoche: null, cargoPersonaAdicional: 0
    });
  }

  editar(tipo: ITipoHabitacion): void {
    if (this.guardando) {
      return;
    }
    this.limpiarAvisos();
    this.mostrarDetalle(tipo);
  }

  // showModal deja el formulario encima de todo y atrapa el foco mientras está abierto
  @ViewChild('ventana') set ventana(ref: ElementRef<HTMLDialogElement> | undefined) {
    if (ref && !ref.nativeElement.open) {
      ref.nativeElement.showModal();
    }
  }

  cerrarEditor(): void {
    if (this.guardando) {
      return;
    }
    this.editorAbierto = false;
    this.seleccionado = null;
    this.formulario.reset();
    this.limpiarAvisos();
  }

  guardar(): void {
    if (this.guardando) {
      return;
    }
    this.formulario.markAllAsTouched();
    this.error = '';
    this.mensaje = '';
    if (this.formulario.invalid) {
      this.error = 'Revise los campos marcados antes de guardar.';
      return;
    }
    const valores = this.formulario.getRawValue();
    const anterior = this.seleccionado;
    const datos: ITipoHabitacion = {
      id: anterior?.id ?? 0,
      nombre: valores.nombre.trim(),
      descripcion: valores.descripcion.trim() || null,
      capacidadAdultos: valores.capacidadAdultos ?? 0,
      capacidadNinos: valores.capacidadNinos ?? 0,
      personasIncluidas: valores.personasIncluidas ?? 0,
      precioBasePorNoche: valores.precioBasePorNoche ?? 0,
      cargoPersonaAdicional: valores.cargoPersonaAdicional ?? 0,
      activo: anterior?.activo ?? true
    };
    const solicitud = anterior ? this.servicio.modificar(datos) : this.servicio.insertar(datos);
    this.guardando = true;
    solicitud.pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.guardando = false)
    ).subscribe({
      next: tipo => {
        this.mostrarDetalle(tipo);
        this.actualizarFila(tipo);
        this.mensaje = anterior ? 'El tipo de habitación se guardó correctamente.' : 'El tipo de habitación se creó correctamente.';
      },
      error: error => this.error = mensajeErrorApi(error, 'No se pudo guardar el tipo de habitación.')
    });
  }

  prepararEstado(tipo: ITipoHabitacion): void {
    if (this.guardando) {
      return;
    }
    this.limpiarAvisos();
    this.accion = { tipo, activar: !tipo.activo };
  }

  confirmarEstado(): void {
    if (this.guardando || !this.accion) {
      return;
    }
    const { tipo, activar } = this.accion;
    // reactivar = modificar, desactivar = borrado lógico
    const solicitud = activar
      ? this.servicio.obtener(tipo.id).pipe(switchMap(actual => this.servicio.modificar({ ...actual, activo: true })))
      : this.servicio.desactivar(tipo.id).pipe(switchMap(() => this.servicio.obtener(tipo.id)));
    this.guardando = true;
    solicitud.pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.guardando = false)
    ).subscribe({
      next: actualizado => {
        this.accion = null;
        this.actualizarFila(actualizado);
        if (this.seleccionado?.id === actualizado.id) {
          this.mostrarDetalle(actualizado);
        }
        this.mensaje = activar
          ? `“${actualizado.nombre}” está activo otra vez y puede asignarse a habitaciones.`
          : `“${actualizado.nombre}” quedó inactivo. No se borró y puede reactivarlo cuando quiera.`;
      },
      error: error => {
        this.accion = null;
        this.error = mensajeErrorApi(error, 'No se pudo cambiar el estado del tipo de habitación.');
      }
    });
  }

  textoCapacidad(tipo: ITipoHabitacion): string {
    const adultos = `${tipo.capacidadAdultos} ${tipo.capacidadAdultos === 1 ? 'adulto' : 'adultos'}`;
    const ninos = `${tipo.capacidadNinos} ${tipo.capacidadNinos === 1 ? 'niño' : 'niños'}`;
    return `${adultos} · ${ninos}`;
  }

  campoInvalido(nombre: keyof typeof this.formulario.controls): boolean {
    const campo = this.formulario.controls[nombre];
    return campo.touched && campo.invalid;
  }

  get personasInvalidas(): boolean {
    const campo = this.formulario.controls.personasIncluidas;
    return campo.touched && (campo.invalid || this.formulario.hasError('excedeCapacidad'));
  }

  private mostrarDetalle(tipo: ITipoHabitacion): void {
    this.seleccionado = tipo;
    this.editorAbierto = true;
    this.formulario.reset({
      nombre: tipo.nombre,
      descripcion: tipo.descripcion ?? '',
      capacidadAdultos: tipo.capacidadAdultos,
      capacidadNinos: tipo.capacidadNinos,
      personasIncluidas: tipo.personasIncluidas,
      precioBasePorNoche: tipo.precioBasePorNoche,
      cargoPersonaAdicional: tipo.cargoPersonaAdicional
    });
  }

  private actualizarFila(tipo: ITipoHabitacion): void {
    this.tipos = this.tipos.some(fila => fila.id === tipo.id)
      ? this.tipos.map(fila => fila.id === tipo.id ? tipo : fila)
      : [...this.tipos, tipo];
  }

  private limpiarAvisos(): void {
    this.error = '';
    this.mensaje = '';
    this.accion = null;
  }
}
