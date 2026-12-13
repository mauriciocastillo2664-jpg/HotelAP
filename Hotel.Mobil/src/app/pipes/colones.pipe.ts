import { Pipe, PipeTransform } from '@angular/core';

const FORMATO_COLONES = new Intl.NumberFormat('es-CR', { style: 'currency', currency: 'CRC', currencyDisplay: 'code' });

/** Muestra un monto en colones con el formato de Costa Rica, por ejemplo ₡45 000,00. */
@Pipe({ name: 'colones', standalone: true })
export class ColonesPipe implements PipeTransform {
  transform(monto: number | null | undefined): string {
    return monto === null || monto === undefined || Number.isNaN(monto) ? '—' : FORMATO_COLONES.format(monto);
  }
}
