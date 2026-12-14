import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { IonContent } from '@ionic/angular/standalone';
import { finalize } from 'rxjs';
import { ITipoIdentificacionRegistro } from '../../models/registro-cliente';
import { RegistroClienteService } from '../../services/registro-cliente.service';
import { mensajeErrorApi } from '../../services/respuesta-api';

function textoObligatorio(control: AbstractControl): ValidationErrors | null {
  return typeof control.value === 'string' && control.value.trim().length > 0 ? null : { required: true };
}

@Component({
  standalone: true,
  host: { class: 'ion-page' },
  imports: [ReactiveFormsModule, RouterLink, IonContent],
  templateUrl: './registro.component.html',
  styleUrl: './registro.component.css'
})
export class RegistroComponent implements OnInit {
  private readonly servicio = inject(RegistroClienteService);
  private readonly destruir = inject(DestroyRef);
  readonly formulario = inject(FormBuilder).nonNullable.group({
    nombres: ['', [textoObligatorio, Validators.maxLength(100)]],
    apellidos: ['', [textoObligatorio, Validators.maxLength(100)]],
    tipoIdentificacionId: [0, [Validators.required, Validators.min(1)]],
    numeroIdentificacion: ['', [textoObligatorio, Validators.maxLength(30)]],
    nombreUsuario: ['', [textoObligatorio, Validators.maxLength(50)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(150)]],
    telefono: ['', Validators.maxLength(20)]
  });

  tipos: ITipoIdentificacionRegistro[] = [];
  cargandoTipos = false;
  enviando = false;
  completado = false;
  correoEnviado = '';
  error = '';
  errorTipos = '';

  ngOnInit(): void {
    this.cargarTipos();
  }

  cargarTipos(): void {
    if (this.cargandoTipos) {
      return;
    }
    this.cargandoTipos = true;
    this.errorTipos = '';
    this.servicio.tiposIdentificacion().pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargandoTipos = false)
    ).subscribe({
      next: tipos => this.tipos = tipos,
      error: error => this.errorTipos = mensajeErrorApi(error, 'No pudimos cargar los tipos de identificación.')
    });
  }

  registrar(): void {
    if (this.enviando || this.completado || this.tipos.length === 0) {
      return;
    }
    this.formulario.markAllAsTouched();
    this.error = '';
    if (this.formulario.invalid) {
      this.error = 'Complete los campos obligatorios e indique un correo válido.';
      return;
    }
    const datos = this.formulario.getRawValue();
    this.enviando = true;
    // No se envían roles, permisos, estados ni vínculos con expedientes existentes.
    this.servicio.registrar({
      nombres: datos.nombres.trim(),
      apellidos: datos.apellidos.trim(),
      tipoIdentificacionId: datos.tipoIdentificacionId,
      numeroIdentificacion: datos.numeroIdentificacion.trim(),
      nombreUsuario: datos.nombreUsuario.trim(),
      email: datos.email.trim(),
      telefono: datos.telefono.trim() || null
    }).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.enviando = false)
    ).subscribe({
      next: () => {
        this.correoEnviado = datos.email.trim();
        this.completado = true;
        this.formulario.reset();
      },
      error: error => this.error = mensajeErrorApi(error, 'No pudimos registrar su cuenta. Intente de nuevo.')
    });
  }
}
