import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Subscription, finalize } from 'rxjs';
import {
  FilaReporte, IColumnaReporte, IDefinicionReporte, REPORTES, compararValores, generarCsv, nombrePeriodo, prepararFilas, separarPalabras
} from '../../modelo/administracion';
import { AdministracionService } from '../../services/administracion.service';
import { AutenticacionService } from '../../services/autenticacion.service';
import { mensajeErrorApi } from '../../services/respuesta-api';

const FILAS_POR_PAGINA = 25;
/** Columnas que traen nombres internos escritos todo junto, como EnLimpieza o PendientePago. */
const CAMPOS_ESTADO = ['estado', 'estadoPago', 'tipoRegistro', 'tipoConcepto', 'direccion', 'tipo'];
const FORMATO_MONEDA = new Intl.NumberFormat('es-CR', { style: 'currency', currency: 'CRC' });
const FORMATO_NUMERO = new Intl.NumberFormat('es-CR', { maximumFractionDigits: 2 });
const FORMATO_FECHA = new Intl.DateTimeFormat('es-CR', { day: '2-digit', month: '2-digit', year: 'numeric' });
const FORMATO_FECHA_HORA = new Intl.DateTimeFormat('es-CR', {
  day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false
});

/** Indicador que se muestra sobre la tabla del reporte. */
export interface IIndicador {
  titulo: string;
  valor: string;
  detalle?: string;
}

interface IGrupoReportes {
  nombre: string;
  reportes: IDefinicionReporte[];
}

@Component({
  selector: 'app-reportes',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './reportes.component.html',
  styleUrls: ['../compartido/pantalla.css', './reportes.component.css']
})
export class ReportesComponent implements OnInit {
  private readonly servicio = inject(AdministracionService);
  private readonly autenticacion = inject(AutenticacionService);
  private readonly constructorFormulario = inject(FormBuilder);
  private readonly destruir = inject(DestroyRef);
  private consulta?: Subscription;

  readonly busqueda = this.constructorFormulario.nonNullable.control('');
  readonly disponibles: IDefinicionReporte[] = REPORTES.filter(reporte => this.autenticacion.tienePermiso(reporte.permiso));

  reporte: IDefinicionReporte | null = null;
  filas: FilaReporte[] = [];
  orden: { campo: string; descendente: boolean } = { campo: '', descendente: false };
  pagina = 1;
  readonly filasPorPagina = FILAS_POR_PAGINA;

  cargando = false;
  error = '';
  /** Momento de la última consulta, para que se sepa qué tan actuales son los datos. */
  consultadoEn: Date | null = null;

  get grupos(): IGrupoReportes[] {
    const nombres = [...new Set(this.disponibles.map(reporte => reporte.grupo))];
    return nombres.map(nombre => ({ nombre, reportes: this.disponibles.filter(reporte => reporte.grupo === nombre) }));
  }

  get filtradas(): FilaReporte[] {
    const reporte = this.reporte;
    if (!reporte) {
      return [];
    }
    const texto = this.normalizar(this.busqueda.value.trim());
    const filas = texto
      ? this.filas.filter(fila => reporte.columnas.some(columna => this.normalizar(this.formatear(columna, fila)).includes(texto)))
      : [...this.filas];
    const { campo, descendente } = this.orden;
    return campo ? filas.sort((a, b) => compararValores(a[campo], b[campo]) * (descendente ? -1 : 1)) : filas;
  }

  get totalPaginas(): number {
    return Math.max(1, Math.ceil(this.filtradas.length / FILAS_POR_PAGINA));
  }

  get filasPagina(): FilaReporte[] {
    const inicio = (this.pagina - 1) * FILAS_POR_PAGINA;
    return this.filtradas.slice(inicio, inicio + FILAS_POR_PAGINA);
  }

  /** Resumen del reporte abierto, calculado sobre las filas que cumplen la búsqueda. */
  get indicadores(): IIndicador[] {
    const filas = this.filtradas;
    const suma = (campo: string) => filas.reduce((total, fila) => total + (typeof fila[campo] === 'number' ? fila[campo] as number : 0), 0);
    const moneda = (monto: number) => FORMATO_MONEDA.format(monto);
    switch (this.reporte?.id) {
      case 'ocupacion': {
        const total = suma('cantidad');
        const ocupadas = filas.filter(fila => String(fila['estado']).toLowerCase().startsWith('ocupad'))
          .reduce((cantidad, fila) => cantidad + Number(fila['cantidad'] ?? 0), 0);
        return [
          { titulo: 'Habitaciones', valor: FORMATO_NUMERO.format(total) },
          { titulo: 'Ocupadas', valor: FORMATO_NUMERO.format(ocupadas) },
          { titulo: 'Ocupación', valor: total ? `${Math.round(ocupadas * 100 / total)} %` : '—' }
        ];
      }
      case 'ingresos':
        return [
          { titulo: 'Total cobrado', valor: moneda(suma('total')) },
          { titulo: 'Meses', valor: FORMATO_NUMERO.format(new Set(filas.map(fila => fila['periodo'])).size) }
        ];
      case 'reservaciones': {
        const vigentes = filas.filter(fila => !String(fila['estado']).toLowerCase().startsWith('cancel'));
        const sumaVigentes = (campo: string) => vigentes.reduce((total, fila) => total + (typeof fila[campo] === 'number' ? fila[campo] as number : 0), 0);
        return [
          { titulo: 'Reservaciones', valor: FORMATO_NUMERO.format(filas.length), detalle: `${filas.length - vigentes.length} ${filas.length - vigentes.length === 1 ? 'cancelada' : 'canceladas'}` },
          { titulo: 'Total sin canceladas', valor: moneda(sumaVigentes('total')) },
          { titulo: 'Saldo pendiente', valor: moneda(sumaVigentes('saldo')) }
        ];
      }
      case 'estado-cuenta':
        return [
          { titulo: 'Total de las cuentas', valor: moneda(suma('montoTotal')) },
          { titulo: 'Abonado', valor: moneda(suma('totalAbonado')) },
          { titulo: 'Por cobrar', valor: moneda(suma('saldo')) }
        ];
      case 'platillos':
        return [
          { titulo: 'Unidades vendidas', valor: FORMATO_NUMERO.format(suma('cantidadVendida')) },
          { titulo: 'Total vendido', valor: moneda(suma('totalVendido')) }
        ];
      case 'tiempos': {
        const medidos = filas.filter(fila => typeof fila['minutosReales'] === 'number');
        const promedio = medidos.length ? suma('minutosReales') / medidos.length : null;
        const tarde = filas.filter(fila => typeof fila['diferencia'] === 'number' && (fila['diferencia'] as number) > 0).length;
        return [
          { titulo: 'Pedidos medidos', valor: FORMATO_NUMERO.format(medidos.length) },
          { titulo: 'Promedio real', valor: promedio === null ? '—' : `${FORMATO_NUMERO.format(Math.round(promedio))} min` },
          { titulo: 'Tardaron más de lo estimado', valor: FORMATO_NUMERO.format(tarde) }
        ];
      }
      default:
        return [];
    }
  }

  ngOnInit(): void {
    if (this.disponibles.length > 0) {
      this.abrir(this.disponibles[0]);
    }
  }

  abrir(reporte: IDefinicionReporte): void {
    this.consulta?.unsubscribe();
    this.reporte = reporte;
    this.filas = [];
    this.orden = { ...reporte.orden };
    this.pagina = 1;
    this.busqueda.setValue('');
    this.consultar();
  }

  consultar(): void {
    const reporte = this.reporte;
    if (!reporte) {
      return;
    }
    this.consulta?.unsubscribe();
    this.cargando = true;
    this.error = '';
    this.consulta = this.servicio.consultarReporte(reporte.ruta).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargando = false)
    ).subscribe({
      next: filas => {
        this.filas = prepararFilas(reporte, filas);
        this.consultadoEn = new Date();
        this.ajustarPagina();
      },
      error: error => this.error = mensajeErrorApi(error, 'No se pudo consultar el reporte.')
    });
  }

  ordenarPor(columna: IColumnaReporte): void {
    this.orden = this.orden.campo === columna.campo
      ? { campo: columna.campo, descendente: !this.orden.descendente }
      : { campo: columna.campo, descendente: columna.tipo !== 'texto' };
    this.pagina = 1;
  }

  ordenAria(columna: IColumnaReporte): 'ascending' | 'descending' | null {
    if (this.orden.campo !== columna.campo) {
      return null;
    }
    return this.orden.descendente ? 'descending' : 'ascending';
  }

  irAPagina(pagina: number): void {
    this.pagina = Math.min(Math.max(1, pagina), this.totalPaginas);
  }

  buscar(): void {
    this.pagina = 1;
  }

  esNumerica(columna: IColumnaReporte): boolean {
    return ['numero', 'moneda', 'minutos'].includes(columna.tipo);
  }

  /** Clase de color para la diferencia de minutos y los saldos. */
  claseValor(columna: IColumnaReporte, fila: FilaReporte): string {
    const valor = fila[columna.campo];
    if (columna.campo === 'diferencia' && typeof valor === 'number') {
      return valor > 0 ? 'valor-alerta' : 'valor-bien';
    }
    if (columna.campo === 'saldo' && typeof valor === 'number' && valor > 0) {
      return 'valor-alerta';
    }
    return '';
  }

  formatear(columna: IColumnaReporte, fila: FilaReporte): string {
    const valor = fila[columna.campo];
    if (valor === null || valor === undefined || valor === '') {
      return '—';
    }
    switch (columna.tipo) {
      case 'moneda':
        return typeof valor === 'number' ? FORMATO_MONEDA.format(valor) : String(valor);
      case 'numero':
        return typeof valor === 'number' ? FORMATO_NUMERO.format(valor) : String(valor);
      case 'minutos':
        return typeof valor === 'number' ? `${valor > 0 && columna.campo === 'diferencia' ? '+' : ''}${valor} min` : String(valor);
      case 'booleano':
        return valor === true ? 'Sí' : 'No';
      case 'fecha':
        return this.formatearFecha(String(valor), false);
      case 'fechaHora':
        return this.formatearFecha(String(valor), true);
      default:
        if (columna.campo === 'periodo') {
          return nombrePeriodo(String(valor));
        }
        return CAMPOS_ESTADO.includes(columna.campo) ? separarPalabras(String(valor)) : String(valor);
    }
  }

  /** Descarga en CSV todo lo que cumple la búsqueda (no solo la página visible). */
  descargarCsv(): void {
    const reporte = this.reporte;
    if (!reporte || this.filtradas.length === 0) {
      return;
    }
    const crudo = (columna: IColumnaReporte, fila: FilaReporte) => {
      const valor = fila[columna.campo];
      if (typeof valor === 'number' && (columna.tipo === 'moneda' || columna.tipo === 'numero' || columna.tipo === 'minutos')) {
        return String(valor).replace('.', ',');
      }
      return this.formatear(columna, fila) === '—' ? '' : this.formatear(columna, fila);
    };
    const contenido = generarCsv(reporte.columnas, this.filtradas, crudo);
    const enlace = document.createElement('a');
    const url = URL.createObjectURL(new Blob([contenido], { type: 'text/csv;charset=utf-8' }));
    enlace.href = url;
    enlace.download = `${reporte.id}-${new Date().toISOString().slice(0, 10)}.csv`;
    enlace.click();
    URL.revokeObjectURL(url);
  }

  private formatearFecha(texto: string, conHora: boolean): string {
    // Las fechas sin hora (AAAA-MM-DD) se leen como fecha local para no correrse un día.
    const fecha = /^\d{4}-\d{2}-\d{2}$/.test(texto) ? new Date(`${texto}T00:00:00`) : new Date(texto);
    if (Number.isNaN(fecha.getTime())) {
      return texto;
    }
    return conHora ? FORMATO_FECHA_HORA.format(fecha) : FORMATO_FECHA.format(fecha);
  }

  private normalizar(texto: string): string {
    return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  }

  private ajustarPagina(): void {
    this.pagina = Math.min(this.pagina, this.totalPaginas);
  }
}
