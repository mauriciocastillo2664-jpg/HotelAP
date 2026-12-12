import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ArrowRight, CalendarDays, ConciergeBell, LucideAngularModule, UtensilsCrossed } from 'lucide-angular';
import { finalize } from 'rxjs';
import { AutenticacionService } from '../../services/autenticacion.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, LucideAngularModule],
  templateUrl: './login.component.html',
  styleUrl: './login.component.css'
})
export class LoginComponent {
  private readonly formularioConstructor = inject(FormBuilder);
  private readonly autenticacion = inject(AutenticacionService);
  private readonly router = inject(Router);

  readonly iconoReservaciones = CalendarDays;
  readonly iconoRecepcion = ConciergeBell;
  readonly iconoRestaurante = UtensilsCrossed;
  readonly iconoIngresar = ArrowRight;

  readonly formulario = this.formularioConstructor.nonNullable.group({
    identificador: ['', [Validators.required, Validators.maxLength(254)]],
    contrasena: ['', [Validators.required, Validators.maxLength(128)]]
  });

  cargando = false;
  mostrarContrasena = false;
  error = '';

  iniciarSesion(): void {
    if (this.cargando) {
      return;
    }

    this.formulario.markAllAsTouched();

    if (this.formulario.invalid) {
      return;
    }

    const datos = this.formulario.getRawValue();
    this.error = '';
    this.cargando = true;

    this.autenticacion.login(datos.identificador.trim(), datos.contrasena)
      .pipe(finalize(() => this.cargando = false))
      .subscribe({
        next: () => {
          this.formulario.controls.contrasena.reset();
          void this.router.navigateByUrl('/inicio');
        },
        error: (respuesta: HttpErrorResponse) => {
          if (respuesta.status === 0) {
            this.error = 'No pudimos conectar con el servidor. Verifique que la API esté disponible.';
            return;
          }

          if (respuesta.status === 429) {
            this.error = 'Se realizaron demasiados intentos. Espere un momento antes de volver a ingresar.';
            return;
          }

          const mensaje = respuesta.error?.error;
          this.error = typeof mensaje === 'string' && mensaje.length > 0
            ? mensaje
            : 'No pudimos iniciar sesión. Revise sus datos e intente de nuevo.';
        }
      });
  }
}
