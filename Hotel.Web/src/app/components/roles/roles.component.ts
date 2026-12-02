import { Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { finalize, forkJoin } from 'rxjs';
import { IPermiso, IRol } from '../../modelo/rol';
import { AutenticacionService } from '../../services/autenticacion.service';
import { RolService } from '../../services/rol.service';
import { mensajeErrorApi } from '../../services/respuesta-api';

interface ICambioPermiso {
  permiso: IPermiso;
  quitar: boolean;
}

@Component({
  selector: 'app-roles',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './roles.component.html',
  styleUrl: './roles.component.css'
})
export class RolesComponent {
  private readonly servicio = inject(RolService);
  private readonly autenticacion = inject(AutenticacionService);
  private readonly destruir = inject(DestroyRef);

  readonly filtro = new FormControl('', { nonNullable: true });
  roles: IRol[] = [];
  permisos: IPermiso[] = [];
  rolSeleccionado: IRol | null = null;
  cambioPendiente: ICambioPermiso | null = null;
  cargando = false;
  cargandoDetalle = false;
  guardando = false;
  requiereReingreso = false;
  error = '';
  errorDetalle = '';
  mensaje = '';

  constructor() {
    this.cargarCatalogos();
  }

  get permisosFiltrados(): IPermiso[] {
    const busqueda = this.filtro.value.trim().toLocaleLowerCase();
    return this.permisos.filter(permiso => {
      return `${permiso.codigo} ${permiso.descripcion ?? ''}`.toLocaleLowerCase().includes(busqueda);
    });
  }

  get operacionEnCurso(): boolean {
    return this.cargando || this.cargandoDetalle || this.guardando;
  }

  get afectaMiCuenta(): boolean {
    const nombreRol = this.rolSeleccionado?.nombre;
    return nombreRol !== undefined && (this.autenticacion.usuario()?.roles.includes(nombreRol) ?? false);
  }

  cargarCatalogos(): void {
    if (this.operacionEnCurso || this.requiereReingreso) {
      return;
    }

    this.cargando = true;
    this.error = '';
    this.errorDetalle = '';
    this.rolSeleccionado = null;
    this.cambioPendiente = null;

    forkJoin({
      roles: this.servicio.listarTodosRoles(),
      permisos: this.servicio.listarTodosPermisos()
    }).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargando = false)
    ).subscribe({
      next: datos => {
        this.roles = datos.roles;
        this.permisos = datos.permisos;
      },
      error: respuesta => {
        this.roles = [];
        this.permisos = [];
        this.error = mensajeErrorApi(respuesta, 'No pudimos cargar los roles y permisos.');
      }
    });
  }

  seleccionarRol(rol: IRol): void {
    if (this.operacionEnCurso || this.requiereReingreso) {
      return;
    }

    this.rolSeleccionado = null;
    this.cambioPendiente = null;
    this.errorDetalle = '';
    this.mensaje = '';
    this.filtro.setValue('');
    this.cargandoDetalle = true;

    this.servicio.obtenerRol(rol.id).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargandoDetalle = false)
    ).subscribe({
      next: detalle => this.rolSeleccionado = detalle,
      error: respuesta => {
        this.errorDetalle = mensajeErrorApi(respuesta, 'No pudimos consultar el detalle del rol.');
      }
    });
  }

  tienePermiso(permisoId: number): boolean {
    return this.rolSeleccionado?.permisos?.some(permiso => permiso.id === permisoId) ?? false;
  }

  prepararCambio(permiso: IPermiso): void {
    if (this.operacionEnCurso || this.requiereReingreso || !this.rolSeleccionado) {
      return;
    }

    this.errorDetalle = '';
    this.mensaje = '';
    this.cambioPendiente = { permiso, quitar: this.tienePermiso(permiso.id) };
  }

  cancelarCambio(): void {
    if (!this.guardando) {
      this.cambioPendiente = null;
    }
  }

  confirmarCambio(): void {
    const cambio = this.cambioPendiente;
    const rol = this.rolSeleccionado;
    if (!cambio || !rol || this.operacionEnCurso || this.requiereReingreso) {
      return;
    }

    const afectaMiCuenta = this.afectaMiCuenta;
    this.guardando = true;
    this.errorDetalle = '';
    this.mensaje = '';
    const solicitud = cambio.quitar
      ? this.servicio.quitarPermiso(rol.id, cambio.permiso.id)
      : this.servicio.asignarPermiso(rol.id, cambio.permiso.id);

    solicitud.pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.guardando = false)
    ).subscribe({
      next: () => {
        const actuales = rol.permisos ?? [];
        // Actualizar solo después de que el servidor confirmó la operación.
        rol.permisos = cambio.quitar
          ? actuales.filter(permiso => permiso.id !== cambio.permiso.id)
          : [...actuales, cambio.permiso];
        this.cambioPendiente = null;
        this.mensaje = cambio.quitar
          ? `Se quitó el permiso ${cambio.permiso.codigo} del rol ${rol.nombre}.`
          : `Se asignó el permiso ${cambio.permiso.codigo} al rol ${rol.nombre}.`;
        this.requiereReingreso = afectaMiCuenta;
        if (afectaMiCuenta) {
          this.autenticacion.finalizarSesion(false);
        }
      },
      error: respuesta => {
        this.cambioPendiente = null;
        this.errorDetalle = mensajeErrorApi(respuesta, 'No pudimos guardar el cambio de permisos.');
      }
    });
  }

  volverAIngresar(): void {
    this.autenticacion.finalizarSesion();
  }
}
