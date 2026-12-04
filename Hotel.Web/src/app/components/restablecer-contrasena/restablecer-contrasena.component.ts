import { Location } from '@angular/common';
import { Component, DestroyRef, OnDestroy, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AutenticacionService } from '../../services/autenticacion.service';
import { ContrasenaService } from '../../services/contrasena.service';
import { mensajeErrorApi } from '../../services/respuesta-api';

function contrasenasCoinciden(control: AbstractControl): ValidationErrors | null {
  return control.get('nuevaContrasena')?.value === control.get('confirmacion')?.value
    ? null
    : { contrasenasDistintas: true };
}

@Component({
  selector: 'app-restablecer-contrasena',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './restablecer-contrasena.component.html',
  styleUrl: '../../estilos/pagina-acceso.css'
})
export class RestablecerContrasenaComponent implements OnInit, OnDestroy {
  private readonly ruta = inject(ActivatedRoute);
  private readonly ubicacion = inject(Location);
  private readonly servicio = inject(ContrasenaService);
  private readonly autenticacion = inject(AutenticacionService);
  private readonly constructorFormulario = inject(FormBuilder);
  private readonly destruir = inject(DestroyRef);
  private token = '';

  readonly formulario = this.constructorFormulario.nonNullable.group({
    nuevaContrasena: ['', [Validators.required, Validators.minLength(12), Validators.maxLength(128)]],
    confirmacion: ['', [Validators.required, Validators.maxLength(128)]]
  }, { validators: contrasenasCoinciden });

  enlaceValido = false;
  guardando = false;
  completado = false;
  mostrarContrasena = false;
  error = '';

  ngOnInit(): void {
    const fragmento = this.ruta.snapshot.fragment ?? '';
    // Retirar el fragmento antes de validar o enviar evita conservar el código en el historial.
    const direccionSinFragmento = this.ubicacion.path(false).split('#')[0];
    this.ubicacion.replaceState(direccionSinFragmento);
    const tokens = new URLSearchParams(fragmento).getAll('token');
    if (tokens.length !== 1 || !/^[A-Za-z0-9_-]{43,512}$/.test(tokens[0])) {
      this.error = 'El enlace no es válido o está incompleto. Solicitá uno nuevo.';
      return;
    }
    this.token = tokens[0];
    this.enlaceValido = true;
  }

  ngOnDestroy(): void {
    this.token = '';
    this.formulario.reset();
  }

  restablecer(): void {
    if (!this.enlaceValido || this.guardando || this.completado) {
      return;
    }
    this.formulario.markAllAsTouched();
    if (this.formulario.invalid) {
      return;
    }
    this.guardando = true;
    this.error = '';
    this.servicio.restablecer({
      token: this.token,
      nuevaContrasena: this.formulario.controls.nuevaContrasena.value
    }).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.guardando = false)
    ).subscribe({
      next: () => {
        this.token = '';
        this.enlaceValido = false;
        this.completado = true;
        this.formulario.reset();
        // El cambio revoca las sesiones anteriores; no se reutiliza otra identidad abierta en esta pestaña.
        this.autenticacion.finalizarSesion(false);
      },
      error: respuesta => {
        this.formulario.reset();
        this.error = mensajeErrorApi(respuesta, 'No pudimos cambiar tu contraseña. Revisá el enlace o solicitá uno nuevo.');
      }
    });
  }
}
