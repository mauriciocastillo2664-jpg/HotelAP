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
