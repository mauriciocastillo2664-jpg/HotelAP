import { DatePipe } from '@angular/common';
import { Component, DestroyRef, OnInit, inject, output } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { finalize, forkJoin } from 'rxjs';
import { ICliente } from '../../modelo/cliente';
import { fotoDelTipo } from '../../modelo/habitacion';
import { IHabitacionDisponible, IReservacion, contarNoches, fechaIso, sumarDias } from '../../modelo/reservacion';
import { ITipoHabitacion } from '../../modelo/tipo-habitacion';
import { IEstadoUsuario } from '../../modelo/usuario';
import { ColonesPipe } from '../../pipes/colones.pipe';
import { AutenticacionService } from '../../services/autenticacion.service';
import { ClienteService } from '../../services/cliente.service';
import { ReservacionService } from '../../services/reservacion.service';
import { mensajeErrorApi } from '../../services/respuesta-api';
import { TipoHabitacionService } from '../../services/tipo-habitacion.service';
import { UsuarioService } from '../../services/usuario.service';

// igual al parámetro MaxNochesPorReserva de la base
export const MAX_NOCHES = 30;

function enteroValido(control: AbstractControl<number | null>): ValidationErrors | null {
  return control.value === null || Number.isInteger(control.value) ? null : { entero: true };
}

function fechasValidas(grupo: AbstractControl): ValidationErrors | null {
  const inicio: string = grupo.get('fechaInicio')?.value ?? '';
  const fin: string = grupo.get('fechaFin')?.value ?? '';
  if (!inicio || !fin) {
    return null;
  }
  if (fin <= inicio) {
    return { fechasInvertidas: true };
  }
  return contarNoches(inicio, fin) > MAX_NOCHES ? { demasiadasNoches: true } : null;
}

interface ICriterios {
  fechaInicio: string;
  fechaFin: string;
  cantidadAdultos: number;
  cantidadNinos: number;
  tipoHabitacionId: number | null;
}

@Component({
  selector: 'app-crear-reservacion',
  standalone: true,
  imports: [ReactiveFormsModule, DatePipe, ColonesPipe],
  templateUrl: './crear-reservacion.component.html',
  styleUrl: './crear-reservacion.component.css'
})
export class CrearReservacionComponent implements OnInit {
  private readonly servicio = inject(ReservacionService);
  private readonly clientesServicio = inject(ClienteService);
  private readonly tiposServicio = inject(TipoHabitacionService);
  private readonly usuariosServicio = inject(UsuarioService);
  private readonly autenticacion = inject(AutenticacionService);
  private readonly constructorFormulario = inject(FormBuilder);
  private readonly destruir = inject(DestroyRef);

  readonly maxNoches = MAX_NOCHES;
  readonly hoy = fechaIso(new Date());
  readonly puedeBuscarClientes = this.autenticacion.tienePermiso('Clientes.Leer');

  // se abre en ventana desde reservaciones, que es la que refresca la lista y muestra el detalle
  readonly reservacionCreada = output<IReservacion>();
  readonly verReservacion = output<number>();
  readonly cerrar = output<void>();

  readonly formularioBusqueda = this.constructorFormulario.group({
    fechaInicio: this.constructorFormulario.nonNullable.control(this.hoy, Validators.required),
    fechaFin: this.constructorFormulario.nonNullable.control(sumarDias(this.hoy, 1), Validators.required),
    cantidadAdultos: this.constructorFormulario.control<number | null>(1, [Validators.required, Validators.min(1), Validators.max(20), enteroValido]),
    cantidadNinos: this.constructorFormulario.control<number | null>(0, [Validators.required, Validators.min(0), Validators.max(20), enteroValido]),
    tipoHabitacionId: this.constructorFormulario.nonNullable.control(0)
  }, { validators: fechasValidas });

  readonly formularioCliente = this.constructorFormulario.nonNullable.group({
    texto: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(100)]]
  });

  readonly formularioDatos = this.constructorFormulario.nonNullable.group({
    codigoDescuento: ['', [Validators.maxLength(20), Validators.pattern(/^\s*[A-Za-z0-9_-]*\s*$/)]],
    observaciones: ['', Validators.maxLength(300)],
    todoIncluido: [false]
  });

  tipos: ITipoHabitacion[] = [];
  estadosCliente: IEstadoUsuario[] = [];
  catalogosListos = false;
  cargandoCatalogos = false;
  errorCatalogos = '';

  criterios: ICriterios | null = null;
  disponibles: IHabitacionDisponible[] = [];
  habitacion: IHabitacionDisponible | null = null;
  buscandoDisponibilidad = false;
  errorDisponibilidad = '';

  clientes: ICliente[] = [];
  textoClienteActual = '';
  cliente: ICliente | null = null;
  buscandoClientes = false;
  errorClientes = '';

  creada: IReservacion | null = null;
  guardando = false;
  error = '';

  get ocupado(): boolean {
    return this.guardando || this.buscandoDisponibilidad;
  }

  get noches(): number {
    const { fechaInicio, fechaFin } = this.formularioBusqueda.getRawValue();
    return contarNoches(fechaInicio, fechaFin);
  }

  get nochesCriterios(): number {
    return this.criterios ? contarNoches(this.criterios.fechaInicio, this.criterios.fechaFin) : 0;
  }

  get fechaInicioInvalida(): boolean {
    const campo = this.formularioBusqueda.controls.fechaInicio;
    return campo.touched && (campo.invalid || campo.value < this.hoy);
  }

  get fechaFinInvalida(): boolean {
    const campo = this.formularioBusqueda.controls.fechaFin;
    return campo.touched && (campo.invalid || this.formularioBusqueda.hasError('fechasInvertidas')
      || this.formularioBusqueda.hasError('demasiadasNoches'));
  }

  get codigoInvalido(): boolean {
    const campo = this.formularioDatos.controls.codigoDescuento;
    return campo.touched && campo.invalid;
  }

  get listaParaConfirmar(): boolean {
    return !!this.criterios && !!this.habitacion && !!this.cliente && this.clienteActivo(this.cliente);
  }

  // estimado, el monto real lo calcula la base
  get impuestoEstimado(): number {
    return this.habitacion ? Math.round((this.habitacion.costoSinImpuestos + this.costoTodoIncluido) * 0.16 * 100) / 100 : 0;
  }

  tarifasTodoIncluido: { adulto: number; nino: number } | null = null;

  cargarTarifasTodoIncluido(): void {
    this.servicio.tarifasTodoIncluido().pipe(takeUntilDestroyed(this.destruir)).subscribe({
      next: tarifas => this.tarifasTodoIncluido = tarifas,
      error: () => this.tarifasTodoIncluido = null
    });
  }

  get costoTodoIncluido(): number {
    if (!this.formularioDatos.controls.todoIncluido.value || !this.criterios || !this.tarifasTodoIncluido) {
      return 0;
    }
    const noches = contarNoches(this.criterios.fechaInicio, this.criterios.fechaFin);
    return Math.round(noches * (this.criterios.cantidadAdultos * this.tarifasTodoIncluido.adulto
      + this.criterios.cantidadNinos * this.tarifasTodoIncluido.nino) * 100) / 100;
  }

  ngOnInit(): void {
    this.cargarTarifasTodoIncluido();
    this.cargarCatalogos();
    // si cambian los criterios hay que volver a buscar
    this.formularioBusqueda.valueChanges.pipe(takeUntilDestroyed(this.destruir)).subscribe(() => {
      if (this.criterios) {
        this.criterios = null;
        this.disponibles = [];
        this.habitacion = null;
      }
    });
  }

  cargarCatalogos(): void {
    if (this.cargandoCatalogos) {
      return;
    }
    this.cargandoCatalogos = true;
    this.errorCatalogos = '';
    forkJoin({
      tipos: this.tiposServicio.listar(),
      estados: this.usuariosServicio.listarEstados()
    }).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargandoCatalogos = false)
    ).subscribe({
      next: ({ tipos, estados }) => {
        this.tipos = tipos.filter(tipo => tipo.activo).sort((a, b) => a.precioBasePorNoche - b.precioBasePorNoche);
        this.estadosCliente = estados;
        this.catalogosListos = true;
      },
      error: error => this.errorCatalogos = mensajeErrorApi(error, 'No se pudieron cargar los tipos de habitación.')
    });
  }

  buscarDisponibilidad(): void {
    if (this.ocupado) {
      return;
    }
    this.formularioBusqueda.markAllAsTouched();
    this.errorDisponibilidad = '';
    const valores = this.formularioBusqueda.getRawValue();
    if (this.formularioBusqueda.invalid || valores.fechaInicio < this.hoy) {
      this.errorDisponibilidad = 'Revise las fechas y la cantidad de huéspedes.';
      return;
    }
    const criterios: ICriterios = {
      fechaInicio: valores.fechaInicio,
      fechaFin: valores.fechaFin,
      cantidadAdultos: valores.cantidadAdultos ?? 1,
      cantidadNinos: valores.cantidadNinos ?? 0,
      tipoHabitacionId: valores.tipoHabitacionId || null
    };
    this.buscandoDisponibilidad = true;
    this.habitacion = null;
    this.servicio.buscarDisponibilidad(criterios).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.buscandoDisponibilidad = false)
    ).subscribe({
      next: disponibles => {
        this.disponibles = disponibles;
        this.criterios = criterios;
      },
      error: error => {
        this.disponibles = [];
        this.criterios = null;
        this.errorDisponibilidad = mensajeErrorApi(error, 'No se pudo consultar la disponibilidad.');
      }
    });
  }

  elegirHabitacion(habitacion: IHabitacionDisponible): void {
    if (!this.ocupado) {
      this.habitacion = habitacion;
      this.error = '';
    }
  }

  buscarClientes(): void {
    if (this.buscandoClientes || !this.puedeBuscarClientes) {
      return;
    }
    this.formularioCliente.markAllAsTouched();
    const texto = this.formularioCliente.controls.texto.value.trim();
    if (!texto) {
      return;
    }
    this.buscandoClientes = true;
    this.errorClientes = '';
    this.clientesServicio.buscar(texto, 1, 10).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.buscandoClientes = false)
    ).subscribe({
      next: clientes => {
        this.clientes = clientes;
        this.textoClienteActual = texto;
      },
      error: error => this.errorClientes = mensajeErrorApi(error, 'No se pudieron buscar los clientes.')
    });
  }

  elegirCliente(cliente: ICliente): void {
    if (!this.ocupado && this.clienteActivo(cliente)) {
      this.cliente = cliente;
      this.error = '';
    }
  }

  cambiarCliente(): void {
    if (!this.guardando) {
      this.cliente = null;
    }
  }

  clienteActivo(cliente: ICliente): boolean {
    const estado = this.estadosCliente.find(registro => registro.id === cliente.estadoUsuarioId);
    // sin catálogo, la base valida el estado al confirmar
    return estado ? estado.permiteAcceso : true;
  }

  nombreEstadoCliente(cliente: ICliente): string {
    return this.estadosCliente.find(registro => registro.id === cliente.estadoUsuarioId)?.nombre ?? '';
  }

  confirmar(): void {
    const criterios = this.criterios;
    const habitacion = this.habitacion;
    const cliente = this.cliente;
    if (this.ocupado || !criterios || !habitacion || !cliente) {
      return;
    }
    this.formularioDatos.markAllAsTouched();
    this.error = '';
    if (this.formularioDatos.invalid) {
      this.error = 'Revise el código de descuento y las observaciones.';
      return;
    }
    if (criterios.fechaInicio < this.hoy) {
      this.error = 'La fecha de entrada ya pasó. Busque la disponibilidad de nuevo.';
      return;
    }
    const { codigoDescuento, observaciones, todoIncluido } = this.formularioDatos.getRawValue();
    this.guardando = true;
    this.servicio.crear({
      ...(todoIncluido ? {
        todoIncluido: true,
        tarifaAdultoEsperada: this.tarifasTodoIncluido?.adulto,
        tarifaNinoEsperada: this.tarifasTodoIncluido?.nino
      } : {}),
      clienteId: cliente.id,
      habitacionId: habitacion.id,
      fechaInicio: criterios.fechaInicio,
      fechaFin: criterios.fechaFin,
      cantidadAdultos: criterios.cantidadAdultos,
      cantidadNinos: criterios.cantidadNinos,
      codigoDescuento: codigoDescuento.trim().toUpperCase() || null,
      observaciones: observaciones.trim() || null
    }).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.guardando = false)
    ).subscribe({
      next: reservacion => {
        this.creada = reservacion;
        this.reservacionCreada.emit(reservacion);
      },
      error: error => this.error = this.mensajeCreacion(error)
    });
  }

  nuevaReservacion(): void {
    this.creada = null;
    this.criterios = null;
    this.disponibles = [];
    this.habitacion = null;
    this.cliente = null;
    this.clientes = [];
    this.textoClienteActual = '';
    this.error = '';
    this.formularioCliente.reset();
    this.formularioDatos.reset();
    this.formularioBusqueda.reset({
      fechaInicio: this.hoy,
      fechaFin: sumarDias(this.hoy, 1),
      cantidadAdultos: 1,
      cantidadNinos: 0,
      tipoHabitacionId: 0
    });
  }

  // la salida se corre para dejar al menos una noche
  ajustarSalida(): void {
    const { fechaInicio, fechaFin } = this.formularioBusqueda.getRawValue();
    if (fechaInicio && (!fechaFin || fechaFin <= fechaInicio)) {
      this.formularioBusqueda.controls.fechaFin.setValue(sumarDias(fechaInicio, 1));
    }
  }

  textoHuespedes(adultos: number, ninos: number): string {
    const textoAdultos = `${adultos} ${adultos === 1 ? 'adulto' : 'adultos'}`;
    return ninos > 0 ? `${textoAdultos} · ${ninos} ${ninos === 1 ? 'niño' : 'niños'}` : textoAdultos;
  }

  // la foto guardada manda; si no hay, la del tipo
  foto(habitacion: IHabitacionDisponible): string | null {
    return habitacion.fotoPrincipal ?? fotoDelTipo(habitacion.tipo);
  }

  amenidades(habitacion: IHabitacionDisponible): string[] {
    return (habitacion.amenidades ?? '').split(',').map(nombre => nombre.trim()).filter(Boolean);
  }

  fecha(texto: string): Date {
    const [anio, mes, dia] = texto.split('-').map(Number);
    return new Date(anio, mes - 1, dia);
  }

  campoInvalido(nombre: 'cantidadAdultos' | 'cantidadNinos'): boolean {
    const campo = this.formularioBusqueda.controls[nombre];
    return campo.touched && campo.invalid;
  }

  // la api da un mensaje genérico, aquí se explican las causas posibles
  private mensajeCreacion(error: unknown): string {
    const estado = (error as { status?: number } | null)?.status;
    const mensaje = mensajeErrorApi(error, 'No se pudo crear la reservación.');
    if (estado === 409 && mensaje.includes('tarifas')) {
      this.cargarTarifasTodoIncluido();
      return 'Las tarifas del todo incluido cambiaron. Revisá el resumen actualizado antes de confirmar.';
    }
    if (estado === 409) {
      this.criterios = null;
      this.disponibles = [];
      this.habitacion = null;
      return 'La habitación se reservó para esas fechas mientras completaba los datos. Busque la disponibilidad de nuevo.';
    }
    if (mensaje.startsWith('La operación no cumple las reglas del hospedaje')) {
      return 'No se pudo crear la reservación. Revise que el código de descuento sea válido y esté vigente, '
        + 'que el cliente esté activo y que la cantidad de huéspedes quepa en la habitación.';
    }
    return mensaje;
  }
}
