export interface IEstadia {
  id: number;
  reservacionId: number;
  checkInReal: string;
  checkOutReal: string | null;
  usuarioCheckInId: number;
  usuarioCheckOutId: number | null;
  // código de 6 dígitos que se le da al huésped en el check-in
  codigoAcceso: string | null;
}

// valores por defecto de los parámetros; leerlos pide Parametros.Editar,
// así que solo se usan para avisos y la base aplica los vigentes
export const HORA_CHECK_IN = '15:00';
export const HORA_CHECK_OUT = '12:00';
export const PORCENTAJE_LATE_CHECKOUT = 50;
export const PORCENTAJE_IVA = 16;

export const ESTADOS_HABITACION_LISTA: readonly number[] = [1, 2];

export function horaActual(fecha: Date): string {
  return `${String(fecha.getHours()).padStart(2, '0')}:${String(fecha.getMinutes()).padStart(2, '0')}`;
}
