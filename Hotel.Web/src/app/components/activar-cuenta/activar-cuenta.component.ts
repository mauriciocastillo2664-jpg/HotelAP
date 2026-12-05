import { Location } from '@angular/common';
import { Component, DestroyRef, OnDestroy, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { InvitacionService } from '../../services/invitacion.service';
import { AutenticacionService } from '../../services/autenticacion.service';
import { mensajeErrorApi } from '../../services/respuesta-api';

function contrasenasCoinciden(control: AbstractControl): ValidationErrors | null {
  return control.get('nuevaContrasena')?.value === control.get('confirmacion')?.value
    ? null
    : { contrasenasDistintas: true };
}

@Component({
  selector: 'app-activar-cuenta',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './activar-cuenta.component.html',
  styleUrl: '../../estilos/pagina-acceso.css'
})
export class ActivarCuentaComponent implements OnInit, OnDestroy {
  private readonly ruta = inject(ActivatedRoute);
  private readonly ubicacion = inject(Location);
  private readonly servicio = inject(InvitacionService);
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
  completada = false;
  mostrarContrasena = false;
  error = '';

  ngOnInit(): void {
    const fragmento = this.ruta.snapshot.fragment ?? '';
    // Retirar el fragmento antes de validar o realizar solicitudes evita conservarlo en el historial.
    const direccionSinFragmento = this.ubicacion.path(false).split('#')[0];
    this.ubicacion.replaceState(direccionSinFragmento);
    const parametros = new URLSearchParams(fragmento);
    const tokens = parametros.getAll('token');
    if (tokens.length !== 1 || !/^[A-Za-z0-9_-]{43,512}$/.test(tokens[0])) {
      this.error = 'El enlace no es válido. Pedile a la administración que te envíe una nueva invitación.';
      return;
    }
    this.token = tokens[0];
    this.enlaceValido = true;
  }

  ngOnDestroy(): void {
    this.token = '';
    this.formulario.reset();
  }

  activarCuenta(): void {
    if (!this.enlaceValido || this.guardando || this.completada) {
      return;
    }
    this.formulario.markAllAsTouched();
    if (this.formulario.invalid) {
      return;
    }
    this.guardando = true;
    this.error = '';
    this.servicio.aceptar({
      token: this.token,
      nuevaContrasena: this.formulario.controls.nuevaContrasena.value
    }).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.guardando = false)
    ).subscribe({
      next: () => {
        this.token = '';
        this.enlaceValido = false;
        this.completada = true;
        this.formulario.reset();
        // La activación no inicia sesión ni debe reutilizar otra identidad abierta en esta pestaña.
        this.autenticacion.finalizarSesion(false);
      },
      error: respuesta => {
        this.formulario.reset();
        this.error = mensajeErrorApi(respuesta, 'No pudimos activar tu cuenta. Revisá el enlace o solicitá otra invitación.');
      }
    });
  }
}
