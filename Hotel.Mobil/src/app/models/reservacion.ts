export interface IReservacion {
  todoIncluido?: boolean;
  tarifaTodoIncluidoAdulto?: number;
  tarifaTodoIncluidoNino?: number;
  montoTodoIncluido?: number;
  id: number;
  codigo: string;
  clienteId: number;
  /** Fecha en formato AAAA-MM-DD. */
  fechaInicio: string;
  /** Fecha en formato AAAA-MM-DD. */
  fechaFin: string;
  cantidadAdultos: number;
  cantidadNinos: number;
  estadoReservacionId: number;
  descuentoId: number | null;
  subtotal: number;
  descuento: number;
  impuestos: number;
  total: number;
  anticipoRequerido: number;
  observaciones: string | null;
  motivoCancelacion: string | null;
  usuarioCreacionId: number | null;
  fechaCreacion: string;
  rowVersion: string;
}

export interface IEstadoReservacion {
  id: number;
  nombre: string;
  ocupaHabitacion: boolean;
}

export interface IReservacionHabitacion {
  id: number;
  reservacionId: number;
  habitacionId: number;
  fechaInicio: string;
  fechaFin: string;
  subtotal: number;
}

export interface IHuespedReservacion {
  id: number;
  reservacionId: number;
  nombreCompleto: string;
  tipoIdentificacionId: number | null;
  numeroIdentificacion: string | null;
  esMenor: boolean;
  esTitular: boolean;
}

export interface IHistorialReservacion {
  id: number;
  reservacionId: number;
  estadoAnteriorId: number | null;
  estadoNuevoId: number;
  usuarioId: number | null;
  motivo: string | null;
  fecha: string;
}

export interface IConsultaDisponibilidad {
  fechaInicio: string;
  fechaFin: string;
  cantidadAdultos: number;
  cantidadNinos: number;
  tipoHabitacionId: number | null;
}

export interface IHabitacionDisponible {
  id: number;
  numero: string;
  piso: number;
  tipo: string;
  precioBasePorNoche: number;
  noches: number;
  /** Costo del hospedaje antes de descuentos e impuestos (incluye recargos de temporada y fin de semana). */
  costoSinImpuestos: number;
  /** Nombres separados por coma. */
  amenidades: string | null;
  fotoPrincipal: string | null;
}

export interface ICotizacionReserva {
  hospedaje: number;
  todoIncluido: number;
  descuento: number;
  porcentajeIva: number;
  porcentajeAnticipo: number;
  impuestos: number;
  total: number;
  anticipo: number;
  saldo: number;
}

export interface ICrearReservacion {
  totalEsperado?: number;
  todoIncluido?: boolean;
  tarifaAdultoEsperada?: number;
  tarifaNinoEsperada?: number;
  clienteId: number;
  habitacionId: number;
  fechaInicio: string;
  fechaFin: string;
  cantidadAdultos: number;
  cantidadNinos: number;
  codigoDescuento: string | null;
  observaciones: string | null;
}

export interface IModificarReservacion {
  reservacionId: number;
  fechaInicio: string;
  fechaFin: string;
  cantidadAdultos: number;
  cantidadNinos: number;
}

/** Identificadores fijos del catálogo EstadosReservacion. */
export const ESTADO_RESERVACION = {
  pendientePago: 1,
  confirmada: 2,
  enCurso: 3,
  completada: 4,
  cancelada: 5
} as const;

/** Solo las reservaciones pendientes de pago o confirmadas se pueden modificar o cancelar. */
export const ESTADOS_EDITABLES: readonly number[] = [ESTADO_RESERVACION.pendientePago, ESTADO_RESERVACION.confirmada];

/** Nombres legibles del catálogo (la base guarda "PendientePago", "EnCurso"). */
const NOMBRES_ESTADO: Record<string, string> = {
  PendientePago: 'Pendiente de pago',
  EnCurso: 'En curso'
};

export function nombreEstadoReservacion(nombre: string): string {
  return NOMBRES_ESTADO[nombre] ?? nombre;
}

/** Fecha local en formato AAAA-MM-DD, el mismo que usan los campos de fecha y la API. */
export function fechaIso(fecha: Date): string {
  const mes = String(fecha.getMonth() + 1).padStart(2, '0');
  const dia = String(fecha.getDate()).padStart(2, '0');
  return `${fecha.getFullYear()}-${mes}-${dia}`;
}

export function sumarDias(fechaTexto: string, dias: number): string {
  const [anio, mes, dia] = fechaTexto.split('-').map(Number);
  return fechaIso(new Date(anio, mes - 1, dia + dias));
}

/** Noches entre dos fechas AAAA-MM-DD; 0 si alguna falta o el orden es inválido. */
export function contarNoches(inicio: string, fin: string): number {
  if (!inicio || !fin) {
    return 0;
  }
  const [a1, m1, d1] = inicio.split('-').map(Number);
  const [a2, m2, d2] = fin.split('-').map(Number);
  const noches = Math.round((Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1)) / 86400000);
  return noches > 0 ? noches : 0;
}
