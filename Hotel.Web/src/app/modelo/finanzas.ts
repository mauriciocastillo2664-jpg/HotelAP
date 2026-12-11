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
  // hospedaje, cargos, consumos a la habitación y ajustes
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
  // viene armado de la api para quien no puede leer clientes
  clienteNombre?: string | null;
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
  // Confirmado o Reversado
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
  // Hospedaje, CargoAdicional, Restaurante, Recargo, Ajuste o Descuento
  tipoConcepto: string;
  descripcion: string;
  cantidad: number;
  precioUnitario: number;
  subtotal: number;
}

export interface IAjusteCuenta {
  id: number;
  reservacionId: number;
  // positivo = cargo, negativo = rebaja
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
  // solo tarjeta guarda los últimos 4 dígitos
  pideDigitos: boolean;
}

// copia del catálogo MetodosPago, la api solo lo da con Usuarios.Gestionar
export const METODOS_PAGO: readonly IMetodoPago[] = [
  { id: 1, nombre: 'Efectivo', requiereReferencia: false, pideDigitos: false },
  { id: 2, nombre: 'Tarjeta', requiereReferencia: true, pideDigitos: true },
  { id: 3, nombre: 'Transferencia', requiereReferencia: true, pideDigitos: false }
];

export const ESTADO_PAGO: Record<number, string> = { 1: 'Pendiente', 2: 'Parcial', 3: 'Pagado', 4: 'Anulado' };

export const ABONO_CONFIRMADO = 'Confirmado';

// si no viene la columna calculada, total menos abonado
export function saldoPago(pago: IPago): number {
  return pago.saldo ?? Math.round((pago.montoTotal - pago.totalAbonado) * 100) / 100;
}

export function nombreMetodoPago(id: number): string {
  return METODOS_PAGO.find(metodo => metodo.id === id)?.nombre ?? `Método #${id}`;
}

// hasta dos decimales, como valida la api
export function montoValido(monto: number | null): boolean {
  return monto !== null && Number.isFinite(monto) && Math.round(monto * 100) / 100 === monto;
}

// cada concepto que suma la cuenta de una reservación, armado por la api
export interface ILineaCuenta {
  tipo: 'Hospedaje' | 'Descuento' | 'Impuesto' | 'Cargo' | 'Restaurante' | 'Ajuste' | string;
  descripcion: string;
  detalle: string | null;
  fecha: string | null;
  monto: number;
}

export interface IAbonoCuenta {
  fecha: string;
  metodo: string;
  referencia: string | null;
  monto: number;
}

export interface IDetalleCuenta {
  reservacionId: number;
  codigo: string;
  lineas: ILineaCuenta[];
  abonos: IAbonoCuenta[];
  total: number;
  pagado: number;
  saldo: number;
}
