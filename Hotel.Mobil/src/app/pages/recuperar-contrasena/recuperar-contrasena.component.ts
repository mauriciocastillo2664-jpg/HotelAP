import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { ContrasenaService } from '../../services/contrasena.service';
import { mensajeErrorApi } from '../../services/respuesta-api';

@Component({
  selector: 'app-recuperar-contrasena',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './recuperar-contrasena.component.html',
  styleUrl: '../../estilos/pagina-acceso.css'
})
export class RecuperarContrasenaComponent {
  private readonly servicio = inject(ContrasenaService);
  private readonly constructorFormulario = inject(FormBuilder);
  private readonly destruir = inject(DestroyRef);

  readonly formulario = this.constructorFormulario.nonNullable.group({
    identificador: ['', [Validators.required, Validators.maxLength(150)]]
  });

  enviando = false;
  enviada = false;
  error = '';

  solicitar(): void {
    if (this.enviando || this.enviada) {
      return;
    }
    this.formulario.markAllAsTouched();
    const identificador = this.formulario.controls.identificador.value.trim();
    if (this.formulario.invalid || identificador.length === 0) {
      return;
    }
    this.enviando = true;
    this.error = '';
    this.servicio.solicitarRecuperacion({ identificador }).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.enviando = false)
    ).subscribe({
      // El servidor responde igual exista o no la cuenta, así que el mensaje no confirma nada.
      next: () => {
        this.enviada = true;
        this.formulario.reset();
      },
      error: respuesta => {
        if (respuesta instanceof HttpErrorResponse && respuesta.status === 503) {
          this.error = 'La recuperación por correo todavía no está disponible. Contactá a la administración del hotel.';
          return;
        }
        this.error = mensajeErrorApi(respuesta, 'No pudimos procesar la solicitud. Intentá de nuevo en un momento.');
      }
    });
  }
}
