export type TipoPagoAplicacion = 'anticipo' | 'saldo' | 'pedido';

export interface IPagoSimulado {
  tipo: TipoPagoAplicacion;
  reservacionId?: number;
  pedidoId?: number;
  solicitudId: string;
  montoEsperado: number;
}

export interface IComprobantePagoSimulado {
  abonoId: number;
  pagoId: number;
  reservacionId: number;
  pedidoId: number | null;
  facturaId: number | null;
  monto: number;
  totalAbonado: number;
  saldo: number;
  estadoReservacionId: number;
  estadoAbono: string;
  simulado: boolean;
}
