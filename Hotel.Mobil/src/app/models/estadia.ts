export interface IEstadia {
  id: number;
  reservacionId: number;
  checkInReal: string;
  checkOutReal: string | null;
  usuarioCheckInId: number;
  usuarioCheckOutId: number | null;
  /** Código de 6 dígitos que se entrega al huésped al registrar la entrada. */
  codigoAcceso: string | null;
}

/**
 * Valores iniciales de los parámetros del hotel (HoraCheckIn, HoraCheckOut, PorcentajeLateCheckout, IVA).
 * Consultarlos requiere el permiso Parametros.Editar, por eso se usan solo para avisos: la base de datos
 * siempre aplica los valores vigentes.
 */
export const HORA_CHECK_IN = '15:00';
export const HORA_CHECK_OUT = '12:00';
export const PORCENTAJE_LATE_CHECKOUT = 50;
export const PORCENTAJE_IVA = 16;

/** Estados de habitación en los que se permite registrar la entrada: Disponible o Reservada. */
export const ESTADOS_HABITACION_LISTA: readonly number[] = [1, 2];

/** Hora local en formato HH:mm. */
export function horaActual(fecha: Date): string {
  return `${String(fecha.getHours()).padStart(2, '0')}:${String(fecha.getMinutes()).padStart(2, '0')}`;
}
