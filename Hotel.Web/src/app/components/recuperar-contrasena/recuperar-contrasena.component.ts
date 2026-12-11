import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, OnDestroy, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AutenticacionService } from '../../services/autenticacion.service';
import { ContrasenaService } from '../../services/contrasena.service';
import { mensajeErrorApi } from '../../services/respuesta-api';

function contrasenasCoinciden(control: AbstractControl): ValidationErrors | null {
  return control.get('nuevaContrasena')?.value === control.get('confirmacion')?.value
    ? null
    : { contrasenasDistintas: true };
}

type Paso = 'solicitar' | 'codigo' | 'listo';

@Component({
  selector: 'app-recuperar-contrasena',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './recuperar-contrasena.component.html',
  styleUrl: '../../estilos/pagina-acceso.css'
})
export class RecuperarContrasenaComponent implements OnDestroy {
  private readonly servicio = inject(ContrasenaService);
  private readonly autenticacion = inject(AutenticacionService);
  private readonly constructorFormulario = inject(FormBuilder);
  private readonly destruir = inject(DestroyRef);

  readonly formulario = this.constructorFormulario.nonNullable.group({
    identificador: ['', [Validators.required, Validators.maxLength(150)]]
  });

  readonly formularioCodigo = this.constructorFormulario.nonNullable.group({
    codigo: ['', [Validators.required, Validators.pattern(/^\d{6}$/)]],
    nuevaContrasena: ['', [Validators.required, Validators.minLength(12), Validators.maxLength(128)]],
    confirmacion: ['', [Validators.required, Validators.maxLength(128)]]
  }, { validators: contrasenasCoinciden });

  paso: Paso = 'solicitar';
  identificador = '';
  enviando = false;
  guardando = false;
  mostrarContrasena = false;
  error = '';
  aviso = '';

  ngOnDestroy(): void {
    this.formularioCodigo.reset();
  }

  solicitar(): void {
    if (this.enviando) {
      return;
    }
    this.formulario.markAllAsTouched();
    const identificador = this.formulario.controls.identificador.value.trim();
    if (this.formulario.invalid || identificador.length === 0) {
      return;
    }
    this.pedirCodigo(identificador, false);
  }

  reenviar(): void {
    if (!this.enviando && this.identificador) {
      this.pedirCodigo(this.identificador, true);
    }
  }

  cambiarCuenta(): void {
    if (this.guardando) {
      return;
    }
    this.paso = 'solicitar';
    this.error = '';
    this.aviso = '';
    this.formularioCodigo.reset();
    this.formulario.reset({ identificador: this.identificador });
  }

  restablecer(): void {
    if (this.paso !== 'codigo' || this.guardando) {
      return;
    }
    this.limpiarCodigo();
    this.formularioCodigo.markAllAsTouched();
    if (this.formularioCodigo.invalid) {
      this.error = 'Revise los campos marcados en rojo.';
      return;
    }
    const { codigo, nuevaContrasena } = this.formularioCodigo.getRawValue();
    this.guardando = true;
    this.error = '';
    this.aviso = '';
    this.servicio.restablecer({ identificador: this.identificador, codigo, nuevaContrasena }).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.guardando = false)
    ).subscribe({
      next: () => {
        this.paso = 'listo';
        this.formularioCodigo.reset();
        // el cambio revoca las sesiones anteriores
        this.autenticacion.finalizarSesion(false);
      },
      error: respuesta => {
        // solo se borra el código; la contraseña escrita se conserva para reintentar
        this.formularioCodigo.controls.codigo.reset();
        this.error = mensajeErrorApi(respuesta, 'No pudimos cambiar su contraseña. Revise el código o solicite uno nuevo.');
      }
    });
  }

  // el código se puede pegar con espacios o guiones; se dejan solo los dígitos
  limpiarCodigo(): void {
    const campo = this.formularioCodigo.controls.codigo;
    const digitos = campo.value.replace(/\D/g, '').slice(0, 6);
    if (digitos !== campo.value) {
      campo.setValue(digitos);
    }
  }

  campoInvalido(nombre: 'codigo' | 'nuevaContrasena'): boolean {
    const campo = this.formularioCodigo.controls[nombre];
    return campo.touched && campo.invalid;
  }

  private pedirCodigo(identificador: string, esReenvio: boolean): void {
    this.enviando = true;
    this.error = '';
    this.aviso = '';
    this.servicio.solicitarRecuperacion({ identificador }).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.enviando = false)
    ).subscribe({
      // el servidor responde igual exista o no la cuenta
      next: () => {
        this.identificador = identificador;
        this.paso = 'codigo';
        this.formularioCodigo.controls.codigo.reset();
        this.aviso = esReenvio
          ? 'Si pasó al menos un minuto desde la solicitud anterior, le enviamos un código nuevo; el anterior ya no sirve.'
          : '';
      },
      error: respuesta => {
        if (respuesta instanceof HttpErrorResponse && respuesta.status === 503) {
          this.error = 'La recuperación por correo todavía no está disponible. Contacte a la administración del hotel.';
          return;
        }
        this.error = mensajeErrorApi(respuesta, 'No pudimos procesar la solicitud. Intente de nuevo en un momento.');
      }
    });
  }
}
