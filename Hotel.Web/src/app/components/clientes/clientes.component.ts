import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, ElementRef, OnInit, ViewChild, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { finalize } from 'rxjs';
import { ICliente, IDatosCliente } from '../../modelo/cliente';
import { ITipoIdentificacion } from '../../modelo/usuario';
import { AutenticacionService } from '../../services/autenticacion.service';
import { ClienteService } from '../../services/cliente.service';
import { mensajeErrorApi } from '../../services/respuesta-api';
import { UsuarioService } from '../../services/usuario.service';

function hoy(): string {
  const fecha = new Date();
  const mes = String(fecha.getMonth() + 1).padStart(2, '0');
  const dia = String(fecha.getDate()).padStart(2, '0');
  return `${fecha.getFullYear()}-${mes}-${dia}`;
}

function fechaNoFutura(control: AbstractControl<string>): ValidationErrors | null {
  return control.value && control.value > hoy() ? { fechaFutura: true } : null;
}

@Component({
  selector: 'app-clientes',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './clientes.component.html',
  styleUrl: './clientes.component.css'
})
export class ClientesComponent implements OnInit {
  private readonly clientesServicio = inject(ClienteService);
  private readonly usuariosServicio = inject(UsuarioService);
  private readonly autenticacion = inject(AutenticacionService);
  private readonly constructorFormulario = inject(FormBuilder);
  private readonly destruir = inject(DestroyRef);

  readonly tamanoPagina = 20;
  readonly fechaMaxima = hoy();
  readonly puedeEditar = this.autenticacion.tienePermiso('Clientes.Editar');

  readonly busqueda = this.constructorFormulario.nonNullable.group({
    texto: ['', Validators.maxLength(100)]
  });

  readonly formulario = this.constructorFormulario.nonNullable.group({
    tipoIdentificacionId: [0, [Validators.required, Validators.min(1)]],
    numeroIdentificacion: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(30)]],
    nombres: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(100)]],
    apellidos: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(100)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(150)]],
    telefono: ['', Validators.maxLength(20)],
    nacionalidad: ['', Validators.maxLength(50)],
    fechaNacimiento: ['', fechaNoFutura],
    preferencias: ['', Validators.maxLength(300)]
  });

  clientes: ICliente[] = [];
  tiposIdentificacion: ITipoIdentificacion[] = [];
  seleccionado: ICliente | null = null;
  editorAbierto = false;
  pagina = 1;
  // vacío = listado completo
  textoActual = '';
  cargando = false;
  cargandoTipos = false;
  cargandoDetalle = false;
  guardando = false;
  tiposListos = false;
  error = '';
  errorLista = '';
  errorTipos = '';
  mensaje = '';
  conflicto = false;

  get ocupado(): boolean {
    return this.guardando || this.cargandoDetalle;
  }

  ngOnInit(): void {
    this.cargarTipos();
    this.cargarClientes(1);
  }

  cargarTipos(): void {
    if (this.cargandoTipos) {
      return;
    }
    this.cargandoTipos = true;
    this.errorTipos = '';
    this.usuariosServicio.listarTiposIdentificacion().pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargandoTipos = false)
    ).subscribe({
      next: tipos => {
        this.tiposIdentificacion = tipos;
        this.tiposListos = true;
      },
      error: error => this.errorTipos = mensajeErrorApi(error, 'No se pudieron cargar los tipos de identificación.')
    });
  }

  buscar(): void {
    if (this.busqueda.invalid) {
      return;
    }
    this.textoActual = this.busqueda.controls.texto.value.trim();
    this.cargarClientes(1);
  }

  limpiarBusqueda(): void {
    this.busqueda.reset();
    this.textoActual = '';
    this.cargarClientes(1);
  }

  cargarClientes(pagina = this.pagina): void {
    if (this.cargando) {
      return;
    }
    this.cargando = true;
    this.errorLista = '';
    const solicitud = this.textoActual
      ? this.clientesServicio.buscar(this.textoActual, pagina, this.tamanoPagina)
      : this.clientesServicio.listar(pagina, this.tamanoPagina);
    solicitud.pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargando = false)
    ).subscribe({
      next: clientes => {
        this.clientes = clientes;
        this.pagina = pagina;
      },
      error: error => this.errorLista = mensajeErrorApi(error, 'No se pudieron consultar los clientes.')
    });
  }

  nuevoCliente(): void {
    if (!this.puedeEditar || this.ocupado || !this.tiposListos) {
      return;
    }
    this.seleccionado = null;
    this.editorAbierto = true;
    this.limpiarAvisos();
    this.formulario.enable();
    this.formulario.reset({ tipoIdentificacionId: this.tiposIdentificacion.find(tipo => tipo.activo)?.id ?? 0 });
  }

  seleccionar(cliente: ICliente): void {
    if (this.ocupado) {
      return;
    }
    this.cargandoDetalle = true;
    this.limpiarAvisos();
    // se vuelve a consultar para tener la rowversion actual
    this.clientesServicio.obtener(cliente.id).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargandoDetalle = false)
    ).subscribe({
      next: datos => this.mostrarDetalle(datos),
      error: error => this.error = mensajeErrorApi(error, 'No se pudieron consultar los datos del cliente.')
    });
  }

  // showModal deja el formulario encima de todo y atrapa el foco mientras está abierto
  @ViewChild('ventana') set ventana(ref: ElementRef<HTMLDialogElement> | undefined) {
    if (ref && !ref.nativeElement.open) {
      ref.nativeElement.showModal();
    }
  }

  cancelarVentana(evento: Event): void {
    evento.preventDefault();
    this.cerrarEditor();
  }

  cerrarEditor(): void {
    if (this.ocupado) {
      return;
    }
    this.editorAbierto = false;
    this.seleccionado = null;
    this.formulario.reset();
    this.limpiarAvisos();
  }

  guardar(): void {
    if (!this.puedeEditar || this.ocupado || !this.tiposListos || this.conflicto) {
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
    const datos: IDatosCliente = {
      id: anterior?.id ?? 0,
      tipoIdentificacionId: valores.tipoIdentificacionId,
      numeroIdentificacion: valores.numeroIdentificacion.trim(),
      nombres: valores.nombres.trim(),
      apellidos: valores.apellidos.trim(),
      email: valores.email.trim(),
      telefono: valores.telefono.trim() || null,
      nacionalidad: valores.nacionalidad.trim() || null,
      fechaNacimiento: valores.fechaNacimiento || null,
      preferencias: valores.preferencias.trim() || null,
      // el descuento no se edita aquí, se conserva el que tenía
      descuentoId: anterior?.descuentoId ?? null,
      rowVersion: anterior?.rowVersion ?? ''
    };
    const solicitud = anterior ? this.clientesServicio.modificar(datos) : this.clientesServicio.insertar(datos);

    this.guardando = true;
    solicitud.pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.guardando = false)
    ).subscribe({
      next: cliente => {
        this.actualizarFila(cliente);
        this.editorAbierto = false;
        this.seleccionado = null;
        this.formulario.reset();
        this.mensaje = anterior ? 'Los datos del cliente se guardaron correctamente.' : 'El cliente se registró correctamente.';
      },
      error: error => {
        this.error = mensajeErrorApi(error, 'No se pudo guardar el cliente.');
        // 409: otro lo modificó o el dato ya existe, hay que recargar
        this.conflicto = error instanceof HttpErrorResponse && error.status === 409 && !!anterior;
      }
    });
  }

  nombreTipo(id: number): string {
    return this.tiposIdentificacion.find(tipo => tipo.id === id)?.nombre ?? '';
  }

  campoInvalido(nombre: keyof typeof this.formulario.controls): boolean {
    const campo = this.formulario.controls[nombre];
    return campo.touched && campo.invalid;
  }

  private mostrarDetalle(cliente: ICliente): void {
    this.seleccionado = cliente;
    this.editorAbierto = true;
    this.conflicto = false;
    this.formulario.reset({
      tipoIdentificacionId: cliente.tipoIdentificacionId,
      numeroIdentificacion: cliente.numeroIdentificacion,
      nombres: cliente.nombres,
      apellidos: cliente.apellidos,
      email: cliente.email,
      telefono: cliente.telefono ?? '',
      nacionalidad: cliente.nacionalidad ?? '',
      fechaNacimiento: cliente.fechaNacimiento ?? '',
      preferencias: cliente.preferencias ?? ''
    });
    if (this.puedeEditar) {
      this.formulario.enable();
    } else {
      this.formulario.disable();
    }
  }

  private actualizarFila(cliente: ICliente): void {
    if (this.clientes.some(fila => fila.id === cliente.id)) {
      this.clientes = this.clientes.map(fila => fila.id === cliente.id ? cliente : fila);
    } else if (this.clientes.length < this.tamanoPagina) {
      this.clientes = [...this.clientes, cliente];
    }
  }

  private limpiarAvisos(): void {
    this.error = '';
    this.mensaje = '';
    this.conflicto = false;
  }
}
