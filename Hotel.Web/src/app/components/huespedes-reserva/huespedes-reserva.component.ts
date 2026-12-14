import {
  Component,
  DestroyRef,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  inject
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Subscription, finalize, forkJoin } from 'rxjs';
import { HuespedesReservaService } from '../../services/huespedes-reserva.service';
import {
  IAcompanante,
  IRegistroHuespedes
} from '../../modelo/registro-huespedes';
import { mensajeErrorApi } from '../../services/respuesta-api';

@Component({
  selector: 'app-huespedes-reserva',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './huespedes-reserva.component.html',
  styleUrl: './huespedes-reserva.component.css'
})
export class HuespedesReservaComponent implements OnChanges {
  @Input() reservacionId = 0;
  @Input() version = '';
  @Output() completoChange = new EventEmitter<boolean>(true);
  @Output() versionChange = new EventEmitter<string>(true);
  @Output() ocupadoChange = new EventEmitter<boolean>(true);
  private readonly servicio = inject(HuespedesReservaService);
  private readonly fb = inject(FormBuilder);
  private readonly destruir = inject(DestroyRef);
  private consulta: Subscription | null = null;
  readonly formulario = this.fb.group({
    acompanantes: this.fb.array<
      ReturnType<HuespedesReservaComponent['crearFila']>
    >([])
  });
  registro: IRegistroHuespedes | null = null;
  tipos: { id: number; nombre: string }[] = [];
  cargando = false;
  guardando = false;
  error = '';
  mensaje = '';

  constructor() {
    this.formulario.valueChanges
      .pipe(takeUntilDestroyed(this.destruir))
      .subscribe(() => {
        this.completoChange.emit(false);
        this.mensaje = '';
      });
  }

  get filas() {
    return this.formulario.controls.acompanantes;
  }
  get titular() {
    return this.registro?.huespedes.find((h) => h.esTitular);
  }

  ngOnChanges(): void {
    if (this.reservacionId > 0) this.cargar();
  }

  cargar(): void {
    if (this.guardando) return;
    this.consulta?.unsubscribe();
    this.cargando = true;
    this.error = '';
    this.mensaje = '';
    this.completoChange.emit(false);
    this.versionChange.emit('');
    this.ocupadoChange.emit(true);
    this.consulta = forkJoin({
      registro: this.servicio.obtener(this.reservacionId),
      tipos: this.servicio.tipos()
    })
      .pipe(
        takeUntilDestroyed(this.destruir),
        finalize(() => {
          this.cargando = false;
          this.ocupadoChange.emit(false);
        })
      )
      .subscribe({
        next: (datos) => {
          this.tipos = datos.tipos;
          this.mostrar(datos.registro);
        },
        error: (error) =>
          (this.error = mensajeErrorApi(
            error,
            'No pudimos consultar los huéspedes.'
          ))
      });
  }

  reglaDocumento(id: number | null) {
    const nombre = this.tipos.find(tipo => tipo.id === id)?.nombre.trim().toLowerCase();
    if (nombre === 'cédula de identidad' || nombre === 'cedula de identidad') {
      return {
        maximo: 11,
        entrada: 'numeric',
        patron: /^(?:[1-9][0-9]{8}|[1-9]-[0-9]{4}-[0-9]{4})$/,
        ayuda: '9 dígitos, con o sin guiones.'
      };
    }
    if (nombre === 'dimex') {
      return {
        maximo: 12,
        entrada: 'numeric',
        patron: /^[1-9][0-9]{10,11}$/,
        ayuda: '11 o 12 dígitos.'
      };
    }
    return { maximo: 30, entrada: 'text', patron: null, ayuda: '' };
  }

  private crearFila(menor: boolean, datos?: IAcompanante) {
    return this.fb.group({
      nombreCompleto: this.fb.nonNullable.control(datos?.nombreCompleto ?? '', [
        Validators.required,
        Validators.minLength(3),
        Validators.maxLength(200),
        Validators.pattern(/\S/)
      ]),
      tipoIdentificacionId: this.fb.control<number | null>(
        datos?.tipoIdentificacionId ?? null,
        menor ? [] : Validators.required
      ),
      numeroIdentificacion: this.fb.nonNullable.control(
        datos?.numeroIdentificacion ?? '',
        menor
          ? [Validators.maxLength(30)]
          : [Validators.required, Validators.maxLength(30)]
      ),
      esMenor: this.fb.nonNullable.control(menor)
    }, {
      validators: fila => {
        const tipo = fila.get('tipoIdentificacionId')?.value ?? null;
        const numero = fila.get('numeroIdentificacion')?.value.trim();
        const { patron } = this.reglaDocumento(tipo);
        return numero && patron && !patron.test(numero) ? { formatoDocumento: true } : null;
      }
    });
  }

  private mostrar(registro: IRegistroHuespedes): void {
    this.registro = registro;
    const adultos = registro.huespedes.filter(
      (h) => !h.esTitular && !h.esMenor
    );
    const ninos = registro.huespedes.filter((h) => !h.esTitular && h.esMenor);
    const filas = [
      ...Array.from(
        { length: Math.max(0, registro.cantidadAdultos - 1) },
        (_, i) => this.crearFila(false, adultos[i])
      ),
      ...Array.from({ length: registro.cantidadNinos }, (_, i) =>
        this.crearFila(true, ninos[i])
      )
    ];
    this.formulario.setControl('acompanantes', this.fb.array(filas), {
      emitEvent: false
    });
    this.formulario.markAsPristine();
    this.formulario.markAsUntouched();
    this.completoChange.emit(registro.completo);
    this.versionChange.emit(registro.rowVersion);
  }

  guardar(): void {
    if (!this.registro?.permiteEditar || this.guardando || this.cargando)
      return;
    this.formulario.markAllAsTouched();
    if (this.filas.controls.some(fila => fila.hasError('formatoDocumento'))) {
      this.error = 'Revise la longitud y el formato del documento indicado.';
      return;
    }
    const acompanantes = this.filas.getRawValue().map((h) => ({
      ...h,
      nombreCompleto: h.nombreCompleto.trim(),
      numeroIdentificacion: h.numeroIdentificacion.trim() || null
    }));
    if (
      this.formulario.invalid ||
      acompanantes.some(
        (h) =>
          h.nombreCompleto.length < 3 ||
          (h.tipoIdentificacionId !== null) !== !!h.numeroIdentificacion
      )
    ) {
      this.error =
        'Completá los nombres y documentos. En menores, el documento es opcional; si lo indicás, elegí también su tipo.';
      return;
    }
    this.guardando = true;
    this.error = '';
    this.ocupadoChange.emit(true);
    this.servicio
      .guardar(this.reservacionId, this.registro.rowVersion, acompanantes)
      .pipe(
        takeUntilDestroyed(this.destruir),
        finalize(() => {
          this.guardando = false;
          this.ocupadoChange.emit(false);
        })
      )
      .subscribe({
        next: (registro) => {
          this.mostrar(registro);
          this.mensaje =
            'Huéspedes guardados. Recepción verificará sus documentos al llegar.';
        },
        error: (error) => {
          this.completoChange.emit(false);
          this.error = mensajeErrorApi(
            error,
            'No pudimos guardar los huéspedes. Recargá si la reserva cambió.'
          );
        }
      });
  }
}
