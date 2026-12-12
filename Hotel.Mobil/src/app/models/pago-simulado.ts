export interface IPagoSimulado {
  reservacionId: number;
  solicitudId: string;
  montoEsperado: number;
}

export interface IComprobantePagoSimulado {
  abonoId: number;
  reservacionId: number;
  monto: number;
  totalAbonado: number;
  saldo: number;
  estadoReservacionId: number;
  estadoAbono: string;
  simulado: boolean;
}
