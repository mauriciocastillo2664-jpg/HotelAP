import { Pipe, PipeTransform } from '@angular/core';

const FORMATO_PORCENTAJE = new Intl.NumberFormat('es-CR', { maximumFractionDigits: 2 });

/** Muestra un porcentaje con el formato de Costa Rica, por ejemplo 12,5 % o +25 % con signo. */
@Pipe({ name: 'porcentaje', standalone: true })
export class PorcentajePipe implements PipeTransform {
  transform(valor: number | null | undefined, conSigno = false): string {
    if (valor === null || valor === undefined || Number.isNaN(valor)) {
      return '—';
    }
    return `${conSigno && valor > 0 ? '+' : ''}${FORMATO_PORCENTAJE.format(valor)} %`;
  }
}
