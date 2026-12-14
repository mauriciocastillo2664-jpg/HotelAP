import { Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { IonContent } from '@ionic/angular/standalone';
import { finalize } from 'rxjs';
import { RegistroClienteService } from '../../services/registro-cliente.service';
import { mensajeErrorApi } from '../../services/respuesta-api';

@Component({
  standalone: true,
  host: { class: 'ion-page' },
  imports: [ReactiveFormsModule, RouterLink, IonContent],
  templateUrl: './reenviar-activacion.component.html'
})
export class ReenviarActivacionComponent {
  private readonly servicio = inject(RegistroClienteService);
  private readonly destruir = inject(DestroyRef);
  readonly formulario = inject(FormBuilder).nonNullable.group({
    email: ['', [Validators.required, Validators.email, Validators.maxLength(150)]]
  });
  enviando = false;
  enviado = false;
  error = '';

  reenviar(): void {
    if (this.enviando || this.enviado) {
      return;
    }
    this.formulario.markAllAsTouched();
    if (this.formulario.invalid) {
      this.error = 'Indique un correo electrónico válido.';
      return;
    }
    this.enviando = true;
    this.error = '';
    this.servicio.reenviar(this.formulario.controls.email.value.trim()).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.enviando = false)
    ).subscribe({
      next: () => {
        this.enviado = true;
        this.formulario.reset();
      },
      error: error => this.error = mensajeErrorApi(error, 'No pudimos procesar la solicitud.')
    });
  }
}
