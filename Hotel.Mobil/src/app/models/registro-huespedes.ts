export interface IAcompanante {
  nombreCompleto: string;
  tipoIdentificacionId: number | null;
  numeroIdentificacion: string | null;
  esMenor: boolean;
}

export interface IRegistroHuespedes {
  reservacionId: number;
  rowVersion: string;
  cantidadAdultos: number;
  cantidadNinos: number;
  permiteEditar: boolean;
  completo: boolean;
  huespedes: (IAcompanante & { id: number; esTitular: boolean })[];
}
