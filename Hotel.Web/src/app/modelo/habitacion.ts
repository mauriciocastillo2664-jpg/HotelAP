export interface IHabitacion {
  id: number;
  numero: string;
  piso: number;
  tipoHabitacionId: number;
  estadoHabitacionId: number;
  activo: boolean;
  // rowversion en base64, se exige al modificar
  rowVersion: string;
}

export interface IEstadoHabitacion {
  id: number;
  nombre: string;
  permiteReservar: boolean;
}

export interface IAmenidad {
  id: number;
  nombre: string;
}

export interface IHistorialEstadoHabitacion {
  id: number;
  habitacionId: number;
  estadoAnteriorId: number | null;
  estadoNuevoId: number;
  usuarioId: number | null;
  motivo: string | null;
  fecha: string;
}

// Reservada y Ocupada las pone el sistema
export const ESTADOS_MANUALES: readonly number[] = [1, 4, 5, 6];

export const ESTADOS_CON_MOTIVO: readonly number[] = [5, 6];

// la base no tiene columna de edificio, va como prefijo del número: A-101
export const EDIFICIOS = ['A', 'B', 'C'] as const;
export const MAXIMO_POR_EDIFICIO = 50;

export function separarNumero(numero: string): { edificio: string; numero: string } {
  const partes = /^([A-Z])-(.+)$/.exec(numero.trim());
  return partes ? { edificio: partes[1], numero: partes[2] } : { edificio: '', numero: numero.trim() };
}

export function armarNumero(edificio: string, numero: string): string {
  return `${edificio}-${numero.trim()}`;
}

export interface IFotoHabitacion {
  url: string;
  descripcion: string;
}

// fotos de public/assets/habitaciones; la api solo acepta urls http, por eso salen del tipo y no de la base
const FOTOS_POR_TIPO: Record<string, { archivo: string; extra: number }> = {
  'simple': { archivo: 'simple', extra: 2 },
  'doble estandar': { archivo: 'doble', extra: 1 },
  'familiar': { archivo: 'familiar', extra: 3 },
  'suite ejecutiva': { archivo: 'suite-ejecutiva', extra: 2 },
  'suite presidencial': { archivo: 'suite-presidencial', extra: 3 }
};

export function fotosDelTipo(nombreTipo: string | null | undefined): IFotoHabitacion[] {
  const clave = (nombreTipo ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
  const tipo = FOTOS_POR_TIPO[clave];
  if (!tipo) {
    return [];
  }
  const ruta = `/assets/habitaciones/${tipo.archivo}`;
  const extras = Array.from({ length: tipo.extra }, (_, i) => ({ url: `${ruta}-${i + 2}.jpg`, descripcion: 'Habitación' }));
  return [{ url: `${ruta}.jpg`, descripcion: 'Habitación' }, ...extras, { url: `${ruta}-bano.jpg`, descripcion: 'Baño' }];
}

export function fotoDelTipo(nombreTipo: string | null | undefined): string | null {
  return fotosDelTipo(nombreTipo)[0]?.url ?? null;
}
