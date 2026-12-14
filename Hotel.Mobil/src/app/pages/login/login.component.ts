import { esPersonalMovil } from '../../guards/huesped.guard';
import { Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { IonContent } from '@ionic/angular/standalone';
import { AutenticacionService } from '../../services/autenticacion.service';
import { mensajeErrorInicioSesion } from '../../services/respuesta-api';

@Component({
  standalone: true,
  host: { class: 'ion-page' },
  imports: [ReactiveFormsModule, RouterLink, IonContent],
  templateUrl: './login.component.html'
})
export class LoginComponent {
  readonly autenticacion = inject(AutenticacionService);
  private readonly router = inject(Router);
  private readonly destruir = inject(DestroyRef);
  readonly formulario = inject(FormBuilder).nonNullable.group({
    identificador: ['', [Validators.required, Validators.maxLength(254)]],
    contrasena: ['', [Validators.required, Validators.maxLength(128)]]
  });
  cargando = false;
  mostrarContrasena = false;
  error = '';

  ingresar(): void {
    if (this.cargando) {
      return;
    }
    this.formulario.markAllAsTouched();
    if (this.formulario.invalid) {
      return;
    }
    this.cargando = true;
    this.error = '';
    const datos = this.formulario.getRawValue();
    this.autenticacion.login(datos.identificador, datos.contrasena).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargando = false)
    ).subscribe({
      next: sesion => {
        this.formulario.controls.contrasena.reset();
        if (esPersonalMovil(this.autenticacion)) {
          void this.router.navigateByUrl('/personal');
          return;
        }
        if (!sesion.usuario.clienteId) {
          this.error = 'Este acceso es para huéspedes. Para trabajar en el hotel, ingrese al portal de empleados.';
          this.autenticacion.cerrarSesion().subscribe({ error: () => undefined });
          return;
        }
        void this.router.navigateByUrl('/inicio');
      },
      error: error => {
        this.error = mensajeErrorInicioSesion(error);
      }
    });
  }
}
