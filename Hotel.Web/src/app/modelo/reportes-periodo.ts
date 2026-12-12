export type TipoReportePeriodo =
  | 'ocupacion'
  | 'reservaciones'
  | 'cobros'
  | 'ventas'
  | 'saldos'
  | 'preparacion';

export interface IConsultaReportePeriodo {
  tipo: TipoReportePeriodo;
  desde: string;
  hasta: string;
  pagina: number;
  tamanoPagina: number;
  estadoHabitacionId?: number;
  tipoHabitacionId?: number;
  clienteId?: number;
  estadoReservacionId?: number;
  incluirSimulados?: boolean;
}

export interface IFiltrosReportePeriodo {
  tiposHabitacion: { id: number; nombre: string }[];
  estadosHabitacion: { id: number; nombre: string }[];
  estadosReservacion: { id: number; nombre: string }[];
  clientes: { id: number; nombre: string }[];
  totalClientes: number;
}

export interface IColumnaPeriodo {
  clave: string;
  titulo: string;
  tipo: string;
}

export interface IReportePeriodo {
  tipo: TipoReportePeriodo;
  titulo: string;
  descripcion: string;
  desde: string;
  hasta: string;
  pagina: number;
  tamanoPagina: number;
  totalRegistros: number;
  generadoUtc: string;
  incluyeSimulados: boolean;
  columnas: IColumnaPeriodo[];
  filas: Record<string, string | number | null>[];
}

export interface IAlertaOperacion {
  tipo: string;
  entidadId: number;
  codigo: string;
  mensaje: string;
}

export interface IDashboardHotel {
  fecha: string;
  actualizadoUtc: string;
  habitacionesActivas: number;
  habitacionesOcupadas: number;
  llegadasPendientes: number;
  salidasPendientes: number;
  pedidosPendientes: number;
  pedidosConDemora: number;
  cobrosRegistradosHoy: number;
  cobrosSimuladosHoy: number;
  saldoPendienteActual: number;
  totalAlertas: number;
  alertas: IAlertaOperacion[];
}

export function fechaHotel(): string {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Costa_Rica',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const valor = (tipo: string) =>
    partes.find((parte) => parte.type === tipo)!.value;
  return `${valor('year')}-${valor('month')}-${valor('day')}`;
}
