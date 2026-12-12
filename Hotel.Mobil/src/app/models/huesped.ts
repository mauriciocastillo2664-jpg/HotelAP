import { ESTADO_RESERVACION, IReservacion } from './reservacion';
import { ESTADO_PEDIDO, IPedido } from './restaurante';

/** Agrupación de las reservaciones en la vista del huésped. */
export type GrupoReservacion = 'proximas' | 'curso' | 'anteriores' | 'canceladas';

export const GRUPOS_RESERVACION: readonly { id: GrupoReservacion; nombre: string; vacio: string }[] = [
  { id: 'proximas', nombre: 'Próximas', vacio: 'No tenés visitas programadas. Usá “Reservar” para planear la próxima.' },
  { id: 'curso', nombre: 'En curso', vacio: 'No tenés una estadía en curso.' },
  { id: 'anteriores', nombre: 'Anteriores', vacio: 'Todavía no tenés estadías terminadas.' },
  { id: 'canceladas', nombre: 'Canceladas', vacio: 'No tenés reservaciones canceladas.' }
];

/** Nombres del catálogo EstadosReservacion, por identificador (el huésped no consulta el catálogo). */
export const NOMBRES_ESTADO_RESERVACION: Record<number, string> = {
  [ESTADO_RESERVACION.pendientePago]: 'Pendiente de pago',
  [ESTADO_RESERVACION.confirmada]: 'Confirmada',
  [ESTADO_RESERVACION.enCurso]: 'En curso',
  [ESTADO_RESERVACION.completada]: 'Completada',
  [ESTADO_RESERVACION.cancelada]: 'Cancelada'
};

export function nombreEstadoReservacionId(id: number): string {
  return NOMBRES_ESTADO_RESERVACION[id] ?? `Estado #${id}`;
}

export function claseEstadoReservacion(id: number): string {
  switch (id) {
    case ESTADO_RESERVACION.pendientePago: return 'estado estado-pendiente';
    case ESTADO_RESERVACION.confirmada: return 'estado estado-confirmada';
    case ESTADO_RESERVACION.enCurso: return 'estado estado-curso';
    case ESTADO_RESERVACION.cancelada: return 'estado estado-cancelada';
    default: return 'estado estado-cerrada';
  }
}

/**
 * Grupo de la reservación. Una reservación pendiente o confirmada cuya salida ya pasó (no se presentó)
 * se muestra entre las anteriores.
 */
export function grupoReservacion(reservacion: Pick<IReservacion, 'estadoReservacionId' | 'fechaFin'>, hoy: string): GrupoReservacion {
  switch (reservacion.estadoReservacionId) {
    case ESTADO_RESERVACION.enCurso: return 'curso';
    case ESTADO_RESERVACION.cancelada: return 'canceladas';
    case ESTADO_RESERVACION.completada: return 'anteriores';
    default: return reservacion.fechaFin < hoy ? 'anteriores' : 'proximas';
  }
}

/** Las próximas, de la más cercana a la más lejana; el resto, de la más reciente a la más antigua. */
export function ordenarReservaciones(reservaciones: IReservacion[], grupo: GrupoReservacion): IReservacion[] {
  const ascendente = grupo === 'proximas';
  return [...reservaciones].sort((a, b) => {
    const comparacion = a.fechaInicio.localeCompare(b.fechaInicio) || a.id - b.id;
    return ascendente ? comparacion : -comparacion;
  });
}

/** Agrupación de los pedidos en la vista del huésped. */
export type GrupoPedido = 'activos' | 'entregados' | 'cancelados';

export const GRUPOS_PEDIDO: readonly { id: GrupoPedido; nombre: string; vacio: string }[] = [
  { id: 'activos', nombre: 'En proceso', vacio: 'No tenés pedidos en proceso.' },
  { id: 'entregados', nombre: 'Entregados', vacio: 'Todavía no tenés pedidos entregados.' },
  { id: 'cancelados', nombre: 'Cancelados', vacio: 'No tenés pedidos cancelados.' }
];

export function grupoPedido(pedido: Pick<IPedido, 'estadoPedidoId'>): GrupoPedido {
  switch (pedido.estadoPedidoId) {
    case ESTADO_PEDIDO.entregado: return 'entregados';
    case ESTADO_PEDIDO.cancelado: return 'cancelados';
    default: return 'activos';
  }
}

/** Pasos que recorre el pedido; los de mesa no pasan por En camino. */
export function pasosPedido(pedido: Pick<IPedido, 'modalidad'>): number[] {
  const pasos: number[] = [ESTADO_PEDIDO.pendiente, ESTADO_PEDIDO.confirmado, ESTADO_PEDIDO.enPreparacion, ESTADO_PEDIDO.listo];
  if (pedido.modalidad !== 'Mesa') {
    pasos.push(ESTADO_PEDIDO.enCamino);
  }
  pasos.push(ESTADO_PEDIDO.entregado);
  return pasos;
}

/** Fechas del servidor sin zona: se leen como hora local, igual que en el resto de la aplicación. */
export function compararFechasDesc(a: string, b: string): number {
  return b.localeCompare(a);
}

export function textoHuespedes(adultos: number, ninos: number): string {
  const textoAdultos = `${adultos} ${adultos === 1 ? 'adulto' : 'adultos'}`;
  return ninos > 0 ? `${textoAdultos} · ${ninos} ${ninos === 1 ? 'niño' : 'niños'}` : textoAdultos;
}

/** Convierte AAAA-MM-DD en fecha local para mostrarla sin desfase de zona horaria. */
export function fechaLocal(texto: string): Date {
  const [anio, mes, dia] = texto.split('-').map(Number);
  return new Date(anio, mes - 1, dia);
}

/** Línea de factura con lo necesario para reconocer un platillo. */
interface ILineaFacturaPlatillo {
  tipoConcepto: string;
  descripcion: string;
  cantidad: number;
  precioUnitario: number;
}

/**
 * Nombres de los platillos del pedido tomados de sus facturas (el huésped no puede consultar el menú).
 * La factura del pedido trae el nombre tal cual; la de la estadía lo trae como "Nombre (pedido #N, Modalidad)".
 * Cada línea del pedido se empareja con la primera línea libre de igual cantidad y precio.
 */
export function nombresPlatillos(
  pedidoId: number,
  detalles: readonly { id: number; cantidad: number; precioUnitario: number }[],
  lineas: readonly ILineaFacturaPlatillo[],
  facturaDelPedido: boolean
): Map<number, string> {
  const marca = `(pedido #${pedidoId},`;
  const libres = lineas.filter(linea => linea.tipoConcepto === 'Restaurante'
    && (facturaDelPedido || linea.descripcion.includes(marca)));
  const nombres = new Map<number, string>();
  for (const detalle of detalles) {
    const indice = libres.findIndex(linea => linea.cantidad === detalle.cantidad && linea.precioUnitario === detalle.precioUnitario);
    if (indice >= 0) {
      const [linea] = libres.splice(indice, 1);
      nombres.set(detalle.id, linea.descripcion.replace(/\s*\(pedido #\d+,[^)]*\)\s*$/, '').trim());
    }
  }
  return nombres;
}
