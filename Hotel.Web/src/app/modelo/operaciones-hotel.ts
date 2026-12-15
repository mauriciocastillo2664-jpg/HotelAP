export interface INotificacion {
  id: number;
  tipo: string;
  entidadId: number;
  mensaje: string;
  fechaUtc: string;
  leida: boolean;
}
export interface ICentroNotificaciones {
  totalNoLeidas: number;
  elementos: INotificacion[];
}
export interface IMesaDisponible {
  id: number;
  nombre: string;
  capacidad: number;
}
export interface IReservaMesa {
  id: number;
  mesaId: number;
  mesa: string;
  cliente: string;
  inicio: string;
  fin: string;
  personas: number;
  estado: string;
  observaciones: string | null;
  version: string;
}
export interface IReservacionActivaMesa {
  reservacionId: number;
  codigo: string;
  cliente: string;
  estado: string;
  habitaciones: string | null;
}
export interface ISolicitudMesa {
  reservacionId: number;
  mesaId: number;
  solicitudId: string;
  inicio: string;
  duracionMinutos: number;
  personas: number;
  observaciones: string | null;
}
