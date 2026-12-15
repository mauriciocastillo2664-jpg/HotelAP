import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, ElementRef, OnInit, ViewChild, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize, forkJoin, of, switchMap } from 'rxjs';
import { IRol } from '../../modelo/rol';
import { IDatosCuenta, IEstadoUsuario, ITipoIdentificacion, IUsuario } from '../../modelo/usuario';
import { AutenticacionService } from '../../services/autenticacion.service';
import { RolService } from '../../services/rol.service';
import { InvitacionService } from '../../services/invitacion.service';
import { mensajeErrorApi } from '../../services/respuesta-api';
import { UsuarioService } from '../../services/usuario.service';

type AccionConfirmada =
  | { tipo: 'estado'; id: number; nombre: string }
  | { tipo: 'asignarRol'; id: number; nombre: string }
  | { tipo: 'quitarRol'; id: number; nombre: string }
  | { tipo: 'reenviarInvitacion'; id: number; nombre: string };

@Component({
  selector: 'app-usuarios',
  standalone: true,
  imports: [ReactiveFormsModule, DatePipe],
  templateUrl: './usuarios.component.html',
  styleUrl: './usuarios.component.css'
})
export class UsuariosComponent implements OnInit {
  private readonly usuariosServicio = inject(UsuarioService);
  private readonly rolesServicio = inject(RolService);
  private readonly invitacionesServicio = inject(InvitacionService);
  private readonly autenticacion = inject(AutenticacionService);
  private readonly constructorFormulario = inject(FormBuilder);
  private readonly destruir = inject(DestroyRef);

  readonly tamanoPagina = 20;
  readonly formulario = this.constructorFormulario.nonNullable.group({
    tipoIdentificacionId: [0, [Validators.required, Validators.min(1)]],
    numeroIdentificacion: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(30)]],
    nombreUsuario: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(50)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(150)]],
    nombres: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(100)]],
    apellidos: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(100)]],
    telefono: ['', Validators.maxLength(20)],
    clienteId: this.constructorFormulario.control<number | null>(null, [Validators.min(1), Validators.pattern(/^\d+$/)])
  });

  usuarios: IUsuario[] = [];
  tiposIdentificacion: ITipoIdentificacion[] = [];
  estados: IEstadoUsuario[] = [];
  roles: IRol[] = [];
  seleccionado: IUsuario | null = null;
  editorAbierto = false;
  pagina = 1;
  cargando = false;
  cargandoCatalogos = false;
  cargandoDetalle = false;
  guardando = false;
  catalogosListos = false;
  error = '';
  errorLista = '';
  errorCatalogos = '';
  mensaje = '';
  conflicto = false;
  requiereIngreso = false;
  accion: AccionConfirmada | null = null;

  get ocupado(): boolean {
    return this.guardando || this.cargandoDetalle || this.requiereIngreso;
  }

  get esCuentaPropia(): boolean {
    return this.seleccionado?.id === this.autenticacion.usuario()?.id;
  }

  ngOnInit(): void {
    this.cargarCatalogos();
    this.cargarUsuarios();
  }

  cargarCatalogos(): void {
    if (this.cargandoCatalogos) {
      return;
    }
    this.cargandoCatalogos = true;
    this.errorCatalogos = '';
    forkJoin({
      tipos: this.usuariosServicio.listarTiposIdentificacion(),
      estados: this.usuariosServicio.listarEstados(),
      roles: this.rolesServicio.listarTodosRoles()
    }).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargandoCatalogos = false)
    ).subscribe({
      next: datos => {
        this.tiposIdentificacion = datos.tipos;
        this.estados = datos.estados;
        this.roles = datos.roles;
        this.catalogosListos = true;
      },
      error: error => this.errorCatalogos = mensajeErrorApi(error, 'No se pudieron cargar los catálogos de cuentas.')
    });
  }

  cargarUsuarios(pagina = this.pagina): void {
    if (this.cargando || this.ocupado) {
      return;
    }
    this.cargando = true;
    this.errorLista = '';
    this.usuariosServicio.listar(pagina, this.tamanoPagina).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargando = false)
    ).subscribe({
      next: usuarios => {
        this.usuarios = usuarios;
        this.pagina = pagina;
      },
      error: error => this.errorLista = mensajeErrorApi(error, 'No se pudieron consultar las cuentas.')
    });
  }

  nuevaCuenta(): void {
    if (this.ocupado || !this.catalogosListos) {
      return;
    }
    this.seleccionado = null;
    this.editorAbierto = true;
    this.error = '';
    this.mensaje = '';
    this.conflicto = false;
    this.accion = null;
    this.formulario.reset({ tipoIdentificacionId: this.tiposIdentificacion.find(tipo => tipo.activo)?.id ?? 0 });
    this.formulario.controls.clienteId.enable();
  }

  seleccionar(usuario: IUsuario): void {
    if (this.ocupado) {
      return;
    }
    this.cargandoDetalle = true;
    this.error = '';
    this.mensaje = '';
    this.accion = null;
    this.usuariosServicio.obtener(usuario.id).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargandoDetalle = false)
    ).subscribe({
      next: datos => {
        this.mostrarDetalle(datos);
        this.conflicto = false;
      },
      error: error => this.error = mensajeErrorApi(error, 'No se pudieron consultar los datos de la cuenta.')
    });
  }

  // showModal deja el formulario encima de todo y atrapa el foco mientras está abierto
  @ViewChild('ventana') set ventana(ref: ElementRef<HTMLDialogElement> | undefined) {
    if (ref && !ref.nativeElement.open) {
      ref.nativeElement.showModal();
    }
  }

  cerrarEditor(): void {
    if (this.ocupado) {
      return;
    }
    this.editorAbierto = false;
    this.seleccionado = null;
    this.formulario.reset();
    this.accion = null;
    this.error = '';
    this.mensaje = '';
  }

  guardar(): void {
    if (this.ocupado || !this.catalogosListos || this.conflicto) {
      return;
    }
    this.formulario.markAllAsTouched();
    this.error = '';
    if (this.formulario.invalid) {
      this.error = 'Revise los campos obligatorios y sus formatos antes de guardar.';
      return;
    }
    const valores = this.formulario.getRawValue();

    const datos: IDatosCuenta = {
      tipoIdentificacionId: valores.tipoIdentificacionId,
      numeroIdentificacion: valores.numeroIdentificacion.trim(),
      nombreUsuario: valores.nombreUsuario.trim(),
      email: valores.email.trim(),
      nombres: valores.nombres.trim(),
      apellidos: valores.apellidos.trim(),
      telefono: valores.telefono.trim() || null,
      clienteId: valores.clienteId
    };
    const seleccionAnterior = this.seleccionado;
    const solicitud = seleccionAnterior
      ? this.usuariosServicio.modificar(seleccionAnterior.id, {
          ...datos,
          rowVersion: seleccionAnterior.rowVersion,
          clienteRowVersion: seleccionAnterior.clienteRowVersion
        })
      : this.usuariosServicio.insertar({ ...datos, enviarInvitacion: false });

    this.guardando = true;
    this.mensaje = '';
    solicitud.pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.guardando = false)
    ).subscribe({
      next: usuario => {
        this.mostrarDetalle(usuario);
        this.actualizarFila(usuario);
        this.mensaje = seleccionAnterior
          ? 'Los datos de la cuenta se guardaron correctamente.'
          : 'Cuenta creada. Asígnele los roles en la sección de acceso. Al iniciar sesión en esta cuenta, debe darle a "¿Olvidó su contraseña?" para crearle una contraseña.';
        this.requiereIngreso = !!seleccionAnterior && this.esCuentaPropia;
        if (this.requiereIngreso) {
          this.autenticacion.finalizarSesion(false);
        }
      },
      error: error => this.mostrarError(error, 'No se pudo guardar la cuenta.')
    });
  }

  prepararEstado(estado: IEstadoUsuario): void {
    if (this.ocupado || this.esCuentaPropia || !this.seleccionado || estado.id === this.seleccionado.estadoUsuarioId
      || estado.nombre === 'PendienteVerificacion' || (this.invitacionPendiente && estado.permiteAcceso)) {
      return;
    }
    this.accion = { tipo: 'estado', id: estado.id, nombre: estado.nombre };
    this.error = '';
    this.mensaje = '';
  }

  get invitacionPendiente(): boolean {
    return this.seleccionado?.invitacionPendiente
      ?? this.estados.some(estado => estado.id === this.seleccionado?.estadoUsuarioId && estado.nombre === 'PendienteVerificacion');
  }

  prepararReenvio(): void {
    if (this.ocupado || !this.seleccionado || !this.invitacionPendiente) {
      return;
    }
    if (this.formulario.dirty) {
      this.error = 'Guarde los cambios de la cuenta antes de reenviar la invitación al correo registrado.';
      return;
    }
    this.error = '';
    this.mensaje = '';
    this.accion = {
      tipo: 'reenviarInvitacion',
      id: this.seleccionado.id,
      nombre: this.seleccionado.email
    };
  }

  prepararRol(rol: IRol, quitar: boolean): void {
    if (this.ocupado || this.esCuentaPropia || !this.seleccionado) {
      return;
    }
    this.accion = { tipo: quitar ? 'quitarRol' : 'asignarRol', id: rol.id, nombre: rol.nombre };
    this.error = '';
    this.mensaje = '';
  }

  confirmarAccion(): void {
    if (this.ocupado || !this.seleccionado || !this.accion) {
      return;
    }
    const usuario = this.seleccionado;
    const accion = this.accion;
    if (accion.tipo === 'reenviarInvitacion' && this.formulario.dirty) {
      this.accion = null;
      this.error = 'Guarde los cambios de la cuenta antes de reenviar la invitación al correo registrado.';
      return;
    }
    const cuentaPropia = this.esCuentaPropia;
    let cambioAplicado = false;
    const solicitud = accion.tipo === 'reenviarInvitacion'
      ? this.invitacionesServicio.reenviar(usuario.id)
      : accion.tipo === 'estado'
        ? this.usuariosServicio.cambiarEstado(usuario.id, accion.id)
        : accion.tipo === 'asignarRol'
          ? this.usuariosServicio.asignarRol(usuario.id, accion.id)
          : this.usuariosServicio.quitarRol(usuario.id, accion.id);

    this.guardando = true;
    solicitud.pipe(
      switchMap(() => {
        cambioAplicado = true;
        // se vuelve a consultar para tener la nueva rowversion y los roles guardados
        return cuentaPropia ? of(null) : this.usuariosServicio.obtener(usuario.id);
      }),
      takeUntilDestroyed(this.destruir),
      finalize(() => this.guardando = false)
    ).subscribe({
      next: datos => {
        this.accion = null;
        this.error = '';
        if (datos) {
          this.mostrarDetalle(datos);
          this.actualizarFila(datos);
        }
        this.mensaje = accion.tipo === 'reenviarInvitacion'
          ? 'Se preparó una nueva invitación en la cola de correos. Los enlaces anteriores ya no pueden usarse.'
          : 'El cambio de acceso se aplicó correctamente.';
        this.requiereIngreso = cuentaPropia;
        if (cuentaPropia) {
          this.autenticacion.finalizarSesion(false);
        }
      },
      error: error => {
        if (cambioAplicado) {
          this.accion = null;
          this.conflicto = true;
          this.error = accion.tipo === 'reenviarInvitacion'
            ? 'La invitación se preparó, pero no se pudieron consultar los datos actuales. Recargue la cuenta antes de continuar.'
            : 'El cambio se aplicó, pero no se pudieron consultar los datos actuales. Recargue la cuenta antes de editarla.';
          return;
        }
        if (accion.tipo === 'reenviarInvitacion') {
          this.accion = null;
          this.error = mensajeErrorApi(error, 'No se pudo preparar la invitación. Revise la configuración de correo e intente nuevamente.');
        } else {
          this.mostrarError(error, 'No se pudo cambiar el acceso de la cuenta.');
        }
      }
    });
  }

  tieneRol(rolId: number): boolean {
    return this.seleccionado?.roles.some(rol => rol.id === rolId) ?? false;
  }

  nombreEstado(id: number): string {
    const nombre = this.estados.find(estado => estado.id === id)?.nombre;
    return nombre === 'PendienteVerificacion' ? 'Pendiente de verificación' : nombre ?? `Estado ${id}`;
  }

  campoInvalido(nombre: keyof typeof this.formulario.controls): boolean {
    const campo = this.formulario.controls[nombre];
    return campo.touched && campo.invalid;
  }

  volverAIngresar(): void {
    this.autenticacion.finalizarSesion();
  }

  private mostrarDetalle(usuario: IUsuario): void {
    this.seleccionado = usuario;
    this.editorAbierto = true;
    this.formulario.reset({
      tipoIdentificacionId: usuario.tipoIdentificacionId,
      numeroIdentificacion: usuario.numeroIdentificacion,
      nombreUsuario: usuario.nombreUsuario,
      email: usuario.email,
      nombres: usuario.nombres,
      apellidos: usuario.apellidos,
      telefono: usuario.telefono ?? '',
      clienteId: usuario.clienteId
    });
    // el vínculo se define al crear la cuenta
    this.formulario.controls.clienteId.disable();
  }

  private actualizarFila(usuario: IUsuario): void {
    if (!this.usuarios.some(fila => fila.id === usuario.id) && this.usuarios.length < this.tamanoPagina) {
      this.usuarios = [...this.usuarios, usuario];
      return;
    }
    this.usuarios = this.usuarios.map(fila => fila.id === usuario.id ? usuario : fila);
  }

  private mostrarError(error: unknown, alternativa: string): void {
    this.error = mensajeErrorApi(error, alternativa);
    // 409: dato repetido o versión vieja, no reenviar sin revisar
    this.conflicto = error instanceof HttpErrorResponse && error.status === 409 && !!this.seleccionado;
  }
}
