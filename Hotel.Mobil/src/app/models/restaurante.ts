export interface ICategoriaPlatillo {
  id: number;
  nombre: string;
  activo: boolean;
}

export interface IPlatillo {
  id: number;
  categoriaId: number;
  nombre: string;
  descripcion: string | null;
  precio: number;
  imagenUrl: string | null;
  /** Minutos. */
  tiempoPreparacion: number;
  esBebida: boolean;
  /** Se puede pedir hoy (por ejemplo, si se acabó un ingrediente se marca no disponible). */
  disponible: boolean;
  activo: boolean;
}

export type ModalidadPedido = 'Mesa' | 'RoomService' | 'Piscina';

export interface IPedido {
  todoIncluido?: boolean;
  id: number;
  clienteId: number;
  reservacionId: number | null;
  habitacionId: number | null;
  modalidad: ModalidadPedido;
  cargoAhabitacion: boolean;
  estadoPedidoId: number;
  descuentoId: number | null;
  fechaPedido: string;
  fechaHoraDeseada: string | null;
  instrucciones: string | null;
  subtotal: number;
  descuento: number;
  recargo: number;
  impuestos: number;
  total: number;
  usuarioId: number | null;
  rowVersion: string;
}

export interface IDetallePedido {
  nombrePlatillo?: string;
  id: number;
  pedidoId: number;
  platilloId: number;
  cantidad: number;
  precioUnitario: number;
  subtotal: number | null;
}

export interface IHistorialPedido {
  id: number;
  pedidoId: number;
  estadoPedidoId: number;
  usuarioId: number | null;
  fecha: string;
}

export interface ICrearPedido {
  clienteId: number;
  modalidad: ModalidadPedido;
  cargarAHabitacion: boolean;
  fechaHoraDeseada: string | null;
  instrucciones: string | null;
  codigoDescuento: string | null;
}

export interface IPagarPedido {
  pedidoId: number;
  metodoPagoId: number;
  referencia: string | null;
  ultimosDigitos: string | null;
}

/** Catálogo EstadosPedido de la base de datos. */
export const ESTADO_PEDIDO = {
  pendiente: 1,
  confirmado: 2,
  enPreparacion: 3,
  listo: 4,
  enCamino: 5,
  entregado: 6,
  cancelado: 7
} as const;

export const NOMBRES_ESTADO_PEDIDO: Record<number, string> = {
  1: 'Pendiente', 2: 'Confirmado', 3: 'En preparación', 4: 'Listo', 5: 'En camino', 6: 'Entregado', 7: 'Cancelado'
};

/** Solo los pedidos pendientes o confirmados aceptan platillos nuevos o se pueden cancelar. */
export const ESTADOS_MODIFICABLES: readonly number[] = [ESTADO_PEDIDO.pendiente, ESTADO_PEDIDO.confirmado];

export const MODALIDADES: readonly { id: ModalidadPedido; nombre: string; descripcion: string }[] = [
  { id: 'Mesa', nombre: 'Mesa', descripcion: 'Se sirve en el restaurante.' },
  { id: 'Piscina', nombre: 'Piscina', descripcion: 'Se lleva al área de la piscina.' },
  { id: 'RoomService', nombre: 'Room service', descripcion: 'Se lleva a la habitación; tiene un recargo.' }
];

/** Parámetro RecargoRoomService de la base de datos. */
export const PORCENTAJE_ROOM_SERVICE = 10;

export function nombreEstadoPedido(id: number): string {
  return NOMBRES_ESTADO_PEDIDO[id] ?? `Estado #${id}`;
}

export function nombreModalidad(modalidad: string): string {
  return MODALIDADES.find(opcion => opcion.id === modalidad)?.nombre ?? modalidad;
}

export function claseEstadoPedido(id: number): string {
  switch (id) {
    case ESTADO_PEDIDO.pendiente: return 'estado estado-pendiente';
    case ESTADO_PEDIDO.confirmado: return 'estado estado-confirmada';
    case ESTADO_PEDIDO.enPreparacion:
    case ESTADO_PEDIDO.listo:
    case ESTADO_PEDIDO.enCamino: return 'estado estado-curso';
    case ESTADO_PEDIDO.cancelado: return 'estado estado-cancelada';
    default: return 'estado estado-cerrada';
  }
}

/**
 * Siguiente paso del pedido en la cocina. Los pedidos de mesa pasan de Listo a Entregado;
 * room service y piscina pasan antes por En camino.
 */
export function siguienteEstadoPedido(pedido: Pick<IPedido, 'estadoPedidoId' | 'modalidad'>): number | null {
  switch (pedido.estadoPedidoId) {
    case ESTADO_PEDIDO.pendiente: return ESTADO_PEDIDO.confirmado;
    case ESTADO_PEDIDO.confirmado: return ESTADO_PEDIDO.enPreparacion;
    case ESTADO_PEDIDO.enPreparacion: return ESTADO_PEDIDO.listo;
    case ESTADO_PEDIDO.listo: return pedido.modalidad === 'Mesa' ? ESTADO_PEDIDO.entregado : ESTADO_PEDIDO.enCamino;
    case ESTADO_PEDIDO.enCamino: return ESTADO_PEDIDO.entregado;
    default: return null;
  }
}

/** Texto del botón que avanza el pedido al siguiente estado. */
export function accionSiguienteEstado(estadoId: number): string {
  switch (estadoId) {
    case ESTADO_PEDIDO.confirmado: return 'Confirmar';
    case ESTADO_PEDIDO.enPreparacion: return 'Empezar a preparar';
    case ESTADO_PEDIDO.listo: return 'Marcar listo';
    case ESTADO_PEDIDO.enCamino: return 'Enviar';
    case ESTADO_PEDIDO.entregado: return 'Marcar entregado';
    default: return 'Avanzar';
  }
}

/**
 * Estimación de los totales como los calcula sp_RecalcularPedido (sin descuento):
 * recargo de room service sobre el subtotal e IVA sobre subtotal más recargo.
 */
export function estimarTotales(subtotal: number, modalidad: ModalidadPedido, porcentajeIva: number) {
  const redondear = (valor: number) => Math.round(valor * 100) / 100;
  const recargo = modalidad === 'RoomService' ? redondear(subtotal * PORCENTAJE_ROOM_SERVICE / 100) : 0;
  const impuestos = redondear((subtotal + recargo) * porcentajeIva / 100);
  return { subtotal: redondear(subtotal), recargo, impuestos, total: redondear(subtotal + recargo + impuestos) };
}
