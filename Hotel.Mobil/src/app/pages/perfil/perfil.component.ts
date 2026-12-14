import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { finalize } from 'rxjs';
import { IActualizarPerfil, IPerfil } from '../../models/perfil';
import { AutenticacionService } from '../../services/autenticacion.service';
import { PerfilService } from '../../services/perfil.service';
import { mensajeErrorApi } from '../../services/respuesta-api';

function textoObligatorio(control: AbstractControl): ValidationErrors | null {
  return typeof control.value === 'string' && control.value.trim().length > 0
    ? null
    : { required: true };
}

function fechaNoFutura(control: AbstractControl): ValidationErrors | null {
  if (!control.value) {
    return null;
  }
  const hoy = fechaLocalActual();
  return control.value <= hoy ? null : { fechaFutura: true };
}

function fechaLocalActual(): string {
  const fecha = new Date();
  const mes = String(fecha.getMonth() + 1).padStart(2, '0');
  const dia = String(fecha.getDate()).padStart(2, '0');
  return `${fecha.getFullYear()}-${mes}-${dia}`;
}

function contrasenasCoinciden(control: AbstractControl): ValidationErrors | null {
  return control.get('nuevaContrasena')?.value === control.get('confirmacion')?.value
    ? null
    : { contrasenasDistintas: true };
}

@Component({
  selector: 'app-perfil',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './perfil.component.html',
  styleUrl: './perfil.component.css'
})
export class PerfilComponent implements OnInit {
  private readonly constructorFormulario = inject(FormBuilder);
  private readonly servicio = inject(PerfilService);
  private readonly autenticacion = inject(AutenticacionService);
  private readonly destruir = inject(DestroyRef);

  readonly fechaMaxima = fechaLocalActual();
  readonly formulario = this.constructorFormulario.nonNullable.group({
    nombres: ['', [textoObligatorio, Validators.maxLength(100)]],
    apellidos: ['', [textoObligatorio, Validators.maxLength(100)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(150)]],
    telefono: ['', Validators.maxLength(20)],
    nacionalidad: ['', Validators.maxLength(50)],
    fechaNacimiento: ['', fechaNoFutura],
    preferencias: ['', Validators.maxLength(300)]
  });

  readonly formularioContrasena = this.constructorFormulario.nonNullable.group({
    contrasenaActual: ['', [Validators.required, Validators.maxLength(1024)]],
    nuevaContrasena: ['', [Validators.required, Validators.minLength(12), Validators.maxLength(128)]],
    confirmacion: ['', [Validators.required, Validators.maxLength(128)]]
  }, { validators: contrasenasCoinciden });

  perfil: IPerfil | null = null;
  cargando = false;
  guardando = false;
  cambiandoContrasena = false;
  conflicto = false;
  requiereReingreso = false;
  error = '';
  errorContrasena = '';
  mensajeExito = '';

  ngOnInit(): void {
    this.cargarPerfil();
  }

  cargarPerfil(): void {
    if (this.cargando || this.guardando || this.cambiandoContrasena || this.requiereReingreso) {
      return;
    }

    this.cargando = true;
    this.error = '';
    this.servicio.obtener().pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargando = false)
    ).subscribe({
      next: perfil => {
        this.perfil = perfil;
        this.conflicto = false;
        this.formulario.reset({
          nombres: perfil.nombres,
          apellidos: perfil.apellidos,
          email: perfil.email,
          telefono: perfil.telefono ?? '',
          nacionalidad: perfil.nacionalidad ?? '',
          fechaNacimiento: perfil.fechaNacimiento ?? '',
          preferencias: perfil.preferencias ?? ''
        });
      },
      error: error => this.error = mensajeErrorApi(error, 'No pudimos cargar su perfil.')
    });
  }

  guardarPerfil(): void {
    if (!this.perfil || this.guardando || this.cambiandoContrasena || this.conflicto || this.requiereReingreso) {
      return;
    }

    this.formulario.markAllAsTouched();
    if (this.formulario.invalid) {
      return;
    }

    const datos = this.formulario.getRawValue();
    const esCliente = this.perfil.clienteId !== null;
    const solicitud: IActualizarPerfil = {
      nombres: datos.nombres.trim(),
      apellidos: datos.apellidos.trim(),
      email: datos.email.trim(),
      telefono: this.opcional(datos.telefono),
      nacionalidad: esCliente ? this.opcional(datos.nacionalidad) : null,
      fechaNacimiento: esCliente ? datos.fechaNacimiento || null : null,
      preferencias: esCliente ? this.opcional(datos.preferencias) : null,
      usuarioRowVersion: this.perfil.usuarioRowVersion,
      clienteRowVersion: esCliente ? this.perfil.clienteRowVersion : null
    };

    this.error = '';
    this.guardando = true;
    this.servicio.actualizar(solicitud).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.guardando = false)
    ).subscribe({
      next: () => this.prepararReingreso('Su perfil se actualizó correctamente. Vuelva a iniciar sesión para usar sus datos actualizados.'),
      error: error => {
        this.conflicto = error instanceof HttpErrorResponse && error.status === 409;
        this.error = this.conflicto
          ? 'No se guardaron los cambios porque existe un conflicto con los datos actuales. Recargue el perfil para revisar su versión más reciente antes de editar otra vez.'
          : mensajeErrorApi(error, 'No pudimos guardar su perfil.');
      }
    });
  }

  cambiarContrasena(): void {
    if (this.guardando || this.cambiandoContrasena || this.requiereReingreso) {
      return;
    }

    this.formularioContrasena.markAllAsTouched();
    if (this.formularioContrasena.invalid) {
      return;
    }

    const datos = this.formularioContrasena.getRawValue();
    this.errorContrasena = '';
    this.cambiandoContrasena = true;
    this.servicio.cambiarContrasena({
      contrasenaActual: datos.contrasenaActual,
      nuevaContrasena: datos.nuevaContrasena
    }).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cambiandoContrasena = false)
    ).subscribe({
      next: () => this.prepararReingreso('Su contraseña se cambió correctamente. Vuelva a iniciar sesión con la nueva contraseña.'),
      error: error => {
        this.formularioContrasena.reset();
        this.errorContrasena = mensajeErrorApi(error, 'No pudimos cambiar la contraseña.');
      }
    });
  }

  volverAIngresar(): void {
    this.autenticacion.finalizarSesion();
  }

  campoInvalido(nombre: keyof typeof this.formulario.controls): boolean {
    const campo = this.formulario.controls[nombre];
    return campo.touched && campo.invalid;
  }

  private prepararReingreso(mensaje: string): void {
    this.formularioContrasena.reset();
    this.requiereReingreso = true;
    this.mensajeExito = mensaje;
    this.formulario.disable();
    this.formularioContrasena.disable();
    this.autenticacion.finalizarSesion(false);
  }

  private opcional(valor: string): string | null {
    return valor.trim() || null;
  }
}
