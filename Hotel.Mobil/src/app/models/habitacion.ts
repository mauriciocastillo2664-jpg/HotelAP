export interface IHabitacion {
  id: number;
  numero: string;
  piso: number;
  tipoHabitacionId: number;
  estadoHabitacionId: number;
  activo: boolean;
  /** Versión de concurrencia en base64; el backend la exige al modificar. */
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

/** Estados que el personal puede asignar a mano (Reservada y Ocupada los asigna el sistema). */
export const ESTADOS_MANUALES: readonly number[] = [1, 4, 5, 6];

/** Estados que exigen un motivo: En mantenimiento y Bloqueada. */
export const ESTADOS_CON_MOTIVO: readonly number[] = [5, 6];
