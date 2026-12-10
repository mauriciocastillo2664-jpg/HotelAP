import { ESTADO_RESERVACION, IReservacion } from './reservacion';
import { ESTADO_PEDIDO, IPedido } from './restaurante';

export type GrupoReservacion = 'proximas' | 'curso' | 'anteriores' | 'canceladas';

export const GRUPOS_RESERVACION: readonly { id: GrupoReservacion; nombre: string; vacio: string }[] = [
  { id: 'proximas', nombre: 'Próximas', vacio: 'No tenés visitas programadas. Usá “Reservar” para planear la próxima.' },
  { id: 'curso', nombre: 'En curso', vacio: 'No tenés una estadía en curso.' },
  { id: 'anteriores', nombre: 'Anteriores', vacio: 'Todavía no tenés estadías terminadas.' },
  { id: 'canceladas', nombre: 'Canceladas', vacio: 'No tenés reservaciones canceladas.' }
];

// el huésped no puede leer el catálogo EstadosReservacion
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

// una pendiente o confirmada cuya salida ya pasó (no se presentó) va en anteriores
export function grupoReservacion(reservacion: Pick<IReservacion, 'estadoReservacionId' | 'fechaFin'>, hoy: string): GrupoReservacion {
  switch (reservacion.estadoReservacionId) {
    case ESTADO_RESERVACION.enCurso: return 'curso';
    case ESTADO_RESERVACION.cancelada: return 'canceladas';
    case ESTADO_RESERVACION.completada: return 'anteriores';
    default: return reservacion.fechaFin < hoy ? 'anteriores' : 'proximas';
  }
}

// próximas de la más cercana, el resto de la más reciente
export function ordenarReservaciones(reservaciones: IReservacion[], grupo: GrupoReservacion): IReservacion[] {
  const ascendente = grupo === 'proximas';
  return [...reservaciones].sort((a, b) => {
    const comparacion = a.fechaInicio.localeCompare(b.fechaInicio) || a.id - b.id;
    return ascendente ? comparacion : -comparacion;
  });
}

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

// los de mesa no pasan por En camino
export function pasosPedido(pedido: Pick<IPedido, 'modalidad'>): number[] {
  const pasos: number[] = [ESTADO_PEDIDO.pendiente, ESTADO_PEDIDO.confirmado, ESTADO_PEDIDO.enPreparacion, ESTADO_PEDIDO.listo];
  if (pedido.modalidad !== 'Mesa') {
    pasos.push(ESTADO_PEDIDO.enCamino);
  }
  pasos.push(ESTADO_PEDIDO.entregado);
  return pasos;
}

// fechas sin zona se leen como hora local
export function compararFechasDesc(a: string, b: string): number {
  return b.localeCompare(a);
}

export function textoHuespedes(adultos: number, ninos: number): string {
  const textoAdultos = `${adultos} ${adultos === 1 ? 'adulto' : 'adultos'}`;
  return ninos > 0 ? `${textoAdultos} · ${ninos} ${ninos === 1 ? 'niño' : 'niños'}` : textoAdultos;
}

// evita que la fecha se corra por la zona horaria
export function fechaLocal(texto: string): Date {
  const [anio, mes, dia] = texto.split('-').map(Number);
  return new Date(anio, mes - 1, dia);
}

interface ILineaFacturaPlatillo {
  tipoConcepto: string;
  descripcion: string;
  cantidad: number;
  precioUnitario: number;
}

// el huésped no ve el menú, así que los nombres salen de las facturas;
// la de la estadía los trae como "Nombre (pedido #N, Modalidad)" y cada línea
// se empareja con la primera libre de igual cantidad y precio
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
