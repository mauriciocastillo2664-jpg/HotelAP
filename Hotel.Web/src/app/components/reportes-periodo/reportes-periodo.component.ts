import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  EMPTY,
  Subscription,
  catchError,
  debounceTime,
  distinctUntilChanged,
  finalize,
  startWith,
  switchMap,
} from 'rxjs';
import {
  IColumnaPeriodo,
  IConsultaReportePeriodo,
  IFiltrosReportePeriodo,
  IReportePeriodo,
  TipoReportePeriodo,
  fechaHotel,
} from '../../modelo/reportes-periodo';
import { ReportesPeriodoService } from '../../services/reportes-periodo.service';
import { mensajeErrorApi } from '../../services/respuesta-api';

@Component({
  selector: 'app-reportes-periodo',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './reportes-periodo.component.html',
  styleUrls: ['../compartido/pantalla.css', './reportes-periodo.component.css'],
})
export class ReportesPeriodoComponent implements OnInit {
  private readonly servicio = inject(ReportesPeriodoService);
  private readonly constructorFormulario = inject(FormBuilder);
  private readonly destruir = inject(DestroyRef);
  private consulta?: Subscription;
  private filtrosAplicados: IConsultaReportePeriodo | null = null;
  private readonly hoy = fechaHotel();

  readonly formulario = this.constructorFormulario.group({
    tipo: this.constructorFormulario.nonNullable.control<TipoReportePeriodo>(
      'ocupacion',
    ),
    desde: [this.hoy.slice(0, 8) + '01', Validators.required],
    hasta: [this.hoy, Validators.required],
    tipoHabitacionId: [null as number | null, Validators.min(1)],
    clienteId: [null as number | null, Validators.min(1)],
    estadoHabitacionId: [null as number | null],
    estadoReservacionId: [null as number | null],
    incluirSimulados: [false],
    tamanoPagina: this.constructorFormulario.nonNullable.control(25),
  });
  readonly busquedaCliente = this.constructorFormulario.nonNullable.control('');
  filtros: IFiltrosReportePeriodo = {
    tiposHabitacion: [],
    estadosHabitacion: [],
    estadosReservacion: [],
    clientes: [],
    totalClientes: 0,
  };
  errorFiltros = '';
  reporte: IReportePeriodo | null = null;
  cargando = false;
  exportando = false;
  error = '';
  aviso = '';

  get usaTipo(): boolean {
    return ['ocupacion', 'reservaciones', 'saldos'].includes(
      this.formulario.controls.tipo.value,
    );
  }
  get usaEstado(): boolean {
    return ['reservaciones', 'saldos'].includes(
      this.formulario.controls.tipo.value,
    );
  }
  get usaCliente(): boolean {
    return this.formulario.controls.tipo.value !== 'ocupacion';
  }
  get totalPaginas(): number {
    return this.reporte
      ? Math.max(
          1,
          Math.ceil(this.reporte.totalRegistros / this.reporte.tamanoPagina),
        )
      : 1;
  }

  ngOnInit(): void {
    this.busquedaCliente.valueChanges
      .pipe(
        startWith(''),
        debounceTime(300),
        distinctUntilChanged(),
        switchMap((busqueda) => {
          this.formulario.controls.clienteId.setValue(null);
          return this.servicio.filtros(busqueda).pipe(
            catchError(() => {
              this.errorFiltros =
                'No se pudieron cargar los filtros. Cambie la búsqueda para reintentar.';
              return EMPTY;
            }),
          );
        }),
        takeUntilDestroyed(this.destruir),
      )
      .subscribe((filtros) => {
        this.filtros = filtros;
        this.errorFiltros = '';
      });
    this.aplicar();
  }

  aplicar(): void {
    this.aviso = '';
    const valores = this.formulario.getRawValue();
    if (
      this.formulario.invalid ||
      !valores.desde ||
      !valores.hasta ||
      valores.hasta < valores.desde
    ) {
      this.error =
        'Revise las fechas y los identificadores. El período máximo es de 366 días.';
      return;
    }
    const filtros: IConsultaReportePeriodo = {
      tipo: valores.tipo,
      desde: valores.desde,
      hasta: valores.hasta,
      pagina: 1,
      tamanoPagina: valores.tamanoPagina,
    };
    if (this.usaTipo && valores.tipoHabitacionId) {
      filtros.tipoHabitacionId = valores.tipoHabitacionId;
    }
    if (this.usaCliente && valores.clienteId) {
      filtros.clienteId = valores.clienteId;
    }
    if (this.usaEstado && valores.estadoReservacionId) {
      filtros.estadoReservacionId = valores.estadoReservacionId;
    }
    if (valores.tipo === 'ocupacion' && valores.estadoHabitacionId) {
      filtros.estadoHabitacionId = valores.estadoHabitacionId;
    }
    if (valores.tipo === 'cobros') {
      filtros.incluirSimulados = valores.incluirSimulados === true;
    }
    this.cargar(filtros);
  }

  cambiarPagina(pagina: number): void {
    if (this.filtrosAplicados && pagina >= 1 && pagina <= this.totalPaginas) {
      this.cargar({ ...this.filtrosAplicados, pagina });
    }
  }

  private cargar(filtros: IConsultaReportePeriodo): void {
    this.consulta?.unsubscribe();
    this.cargando = true;
    this.error = '';
    this.consulta = this.servicio
      .consultar(filtros)
      .pipe(
        takeUntilDestroyed(this.destruir),
        finalize(() => (this.cargando = false)),
      )
      .subscribe({
        next: (reporte) => {
          this.reporte = reporte;
          this.filtrosAplicados = { ...filtros };
        },
        error: (error) =>
          (this.error = mensajeErrorApi(
            error,
            'No se pudo consultar el reporte. Puede volver a intentarlo.',
          )),
      });
  }

  exportar(): void {
    if (!this.filtrosAplicados || this.cargando || this.exportando) {
      return;
    }
    const filtros = { ...this.filtrosAplicados };
    this.exportando = true;
    this.error = '';
    this.aviso = '';
    this.servicio
      .exportar(filtros)
      .pipe(
        takeUntilDestroyed(this.destruir),
        finalize(() => (this.exportando = false)),
      )
      .subscribe({
        next: (archivo) => {
          const url = URL.createObjectURL(archivo);
          const enlace = document.createElement('a');
          enlace.href = url;
          enlace.download = `${filtros.tipo}-${filtros.desde}-${filtros.hasta}.xlsx`;
          enlace.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          this.aviso =
            'Excel descargado con todas las filas del filtro aplicado, hasta 10 000.';
        },
        error: async (error: unknown) => {
          if (
            error instanceof HttpErrorResponse &&
            error.error instanceof Blob
          ) {
            try {
              const cuerpo = JSON.parse(await error.error.text());
              error = new HttpErrorResponse({
                status: error.status,
                error: cuerpo,
              });
            } catch {
              // Conserva el mensaje general si la respuesta no contiene JSON.
            }
          }
          if (!this.destruir.destroyed) {
            this.error = mensajeErrorApi(
              error,
              'No se pudo descargar el Excel. Vuelva a intentarlo.',
            );
          }
        },
      });
  }

  mostrar(
    valor: string | number | null | undefined,
    columna: IColumnaPeriodo,
  ): string {
    if (valor === null || valor === undefined) {
      return '—';
    }
    if (columna.tipo === 'fecha' || columna.tipo === 'fechaHora') {
      // Las fechas operativas ya corresponden a Costa Rica; no se desplazan por la zona del dispositivo.
      const texto = String(valor);
      const fecha = texto.slice(0, 10).split('-').reverse().join('/');
      return columna.tipo === 'fechaHora'
        ? `${fecha} ${texto.slice(11, 16)}`
        : fecha;
    }
    if (typeof valor === 'number') {
      return new Intl.NumberFormat(
        'es-CR',
        columna.tipo === 'moneda'
          ? { style: 'currency', currency: 'CRC' }
          : { maximumFractionDigits: 2 },
      ).format(valor);
    }
    return valor;
  }
}
