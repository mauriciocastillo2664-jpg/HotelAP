export interface ICargoAdicional {
  id: number;
  reservacionId: number;
  concepto: string;
  monto: number;
  impuesto: number;
  esLateCheckout: boolean;
  usuarioId: number | null;
  fecha: string;
}

export interface IPago {
  id: number;
  clienteId: number;
  reservacionId: number | null;
  pedidoId: number | null;
  /** Total de la cuenta: hospedaje, cargos, consumos cargados a la habitación y ajustes. */
  montoTotal: number;
  totalAbonado: number;
  saldo: number | null;
  estadoPagoId: number;
  facturaId: number | null;
  fechaCreacion: string;
  fechaActualizacion: string | null;
  rowVersion: string;
}

export interface IFactura {
  id: number;
  numeroFactura: string;
  clienteId: number;
  reservacionId: number | null;
  pedidoId: number | null;
  subtotal: number;
  descuento: number;
  impuestos: number;
  total: number;
  totalPagado: number;
  fechaEmision: string;
  usuarioId: number | null;
}

export interface IAbono {
  id: number;
  pagoId: number;
  metodoPagoId: number;
  monto: number;
  referencia: string | null;
  ultimosDigitosTarjeta: string | null;
  /** 'Confirmado' o 'Reversado'. */
  estado: string;
  motivoReverso: string | null;
  fechaAbono: string;
  usuarioId: number | null;
}

export interface IRegistrarAbono {
  reservacionId: number;
  monto: number;
  metodoPagoId: number;
  referencia: string | null;
  ultimosDigitos: string | null;
}

export interface IFacturaDetalle {
  id: number;
  facturaId: number;
  /** Hospedaje, CargoAdicional, Restaurante, Recargo o Ajuste. */
  tipoConcepto: string;
  descripcion: string;
  cantidad: number;
  precioUnitario: number;
  subtotal: number;
}

export interface IAjusteCuenta {
  id: number;
  reservacionId: number;
  /** Positivo = cargo; negativo = rebaja. */
  monto: number;
  motivo: string;
  usuarioId: number;
  autorizadoPorId: number;
  fecha: string;
}

export interface IMetodoPago {
  id: number;
  nombre: string;
  requiereReferencia: boolean;
  /** Solo la tarjeta registra los últimos cuatro dígitos. */
  pideDigitos: boolean;
}

/**
 * Catálogo MetodosPago de la base de datos. La API solo lo expone con el permiso Usuarios.Gestionar,
 * así que se replica aquí; el sistema rechaza un método inactivo o una referencia faltante.
 */
export const METODOS_PAGO: readonly IMetodoPago[] = [
  { id: 1, nombre: 'Efectivo', requiereReferencia: false, pideDigitos: false },
  { id: 2, nombre: 'Tarjeta', requiereReferencia: true, pideDigitos: true },
  { id: 3, nombre: 'Transferencia', requiereReferencia: true, pideDigitos: false }
];

/** Catálogo EstadosPago. */
export const ESTADO_PAGO: Record<number, string> = { 1: 'Pendiente', 2: 'Parcial', 3: 'Pagado', 4: 'Anulado' };

export const ABONO_CONFIRMADO = 'Confirmado';

/** Saldo de un pago: la columna calculada o, si no viene, total menos abonado. */
export function saldoPago(pago: IPago): number {
  return pago.saldo ?? Math.round((pago.montoTotal - pago.totalAbonado) * 100) / 100;
}

export function nombreMetodoPago(id: number): string {
  return METODOS_PAGO.find(metodo => metodo.id === id)?.nombre ?? `Método #${id}`;
}

/** Montos con hasta dos decimales, como los valida la API. */
export function montoValido(monto: number | null): boolean {
  return monto !== null && Number.isFinite(monto) && Math.round(monto * 100) / 100 === monto;
}
