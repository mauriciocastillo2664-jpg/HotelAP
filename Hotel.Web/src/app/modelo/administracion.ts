import { fechaIso } from './reservacion';

export type TipoDatoParametro = 'Decimal' | 'Entero' | 'Hora' | 'Texto';

export interface IParametro {
  id: number;
  clave: string;
  valor: string;
  tipoDato: TipoDatoParametro;
  descripcion: string | null;
  fechaModificacion: string;
}

// la api aplica las mismas reglas
export interface IDefinicionParametro {
  etiqueta: string;
  ayuda: string;
  grupo: string;
  // %, horas, noches…
  unidad?: string;
  minimo?: number;
  maximo?: number;
  esCorreo?: boolean;
}

export const GRUPOS_PARAMETROS: readonly string[] = ['Datos del hotel', 'Horarios', 'Cobros e impuestos', 'Reservaciones', 'Correo y seguridad', 'Otros'];

export const DEFINICIONES_PARAMETROS: Readonly<Record<string, IDefinicionParametro>> = {
  NombreHotel: { etiqueta: 'Nombre del hotel', ayuda: 'Nombre comercial que aparece en facturas y correos.', grupo: 'Datos del hotel' },
  CorreoHotel: { etiqueta: 'Correo del hotel', ayuda: 'Dirección desde la que se envían y reciben los mensajes.', grupo: 'Datos del hotel', esCorreo: true },
  PrefijoReservacion: { etiqueta: 'Prefijo de reservaciones', ayuda: 'Inicio del código de cada reservación nueva, por ejemplo HOT-2026-12-00001.', grupo: 'Datos del hotel' },
  HoraCheckIn: { etiqueta: 'Hora de entrada', ayuda: 'Desde esta hora se puede registrar el check-in sin autorización.', grupo: 'Horarios' },
  HoraCheckOut: { etiqueta: 'Hora de salida', ayuda: 'Hora límite de salida; después se cobra la salida tardía.', grupo: 'Horarios' },
  IVA: { etiqueta: 'Impuesto (IVA)', ayuda: 'Porcentaje que se suma a hospedaje, cargos y pedidos.', grupo: 'Cobros e impuestos', unidad: '%', minimo: 0, maximo: 100 },
  PorcentajeAnticipo: { etiqueta: 'Anticipo para confirmar', ayuda: 'Parte del total que se debe pagar para confirmar una reservación.', grupo: 'Cobros e impuestos', unidad: '%', minimo: 0, maximo: 100 },
  PorcentajeLateCheckout: { etiqueta: 'Salida tardía', ayuda: 'Porcentaje de una noche que se cobra por salir después de la hora límite.', grupo: 'Cobros e impuestos', unidad: '%', minimo: 0, maximo: 100 },
  RecargoFinDeSemana: { etiqueta: 'Recargo de fin de semana', ayuda: 'Porcentaje extra en las noches de viernes y sábado.', grupo: 'Cobros e impuestos', unidad: '%', minimo: 0, maximo: 100 },
  RecargoRoomService: { etiqueta: 'Recargo de room service', ayuda: 'Porcentaje extra por llevar el pedido a la habitación.', grupo: 'Cobros e impuestos', unidad: '%', minimo: 0, maximo: 100 },
  TodoIncluidoAdultoPorNoche: {
    etiqueta: 'Todo incluido por adulto y noche',
    ayuda: 'Adicional al hospedaje, antes de IVA. Las reservas existentes conservan su tarifa.',
    grupo: 'Reservaciones', unidad: 'CRC', minimo: 0.01, maximo: 1000000
  },
  TodoIncluidoNinoPorNoche: {
    etiqueta: 'Todo incluido por niño y noche',
    ayuda: 'Adicional al hospedaje, antes de IVA. Las reservas existentes conservan su tarifa.',
    grupo: 'Reservaciones', unidad: 'CRC', minimo: 0.01, maximo: 1000000
  },
  MaxNochesPorReserva: { etiqueta: 'Máximo de noches', ayuda: 'Noches permitidas en una sola reservación.', grupo: 'Reservaciones', unidad: 'noches', minimo: 1 },
  HorasCancelacionSinCargo: { etiqueta: 'Cancelación sin cargo', ayuda: 'Cancelando con más horas de anticipación se reembolsa lo abonado.', grupo: 'Reservaciones', unidad: 'horas', minimo: 0 },
  MaxIntentosCorreo: { etiqueta: 'Intentos de envío de correo', ayuda: 'Intentos antes de marcar un correo como fallido.', grupo: 'Correo y seguridad', unidad: 'intentos', minimo: 1 },
  MinutosTokenRecuperacion: { etiqueta: 'Vigencia del código de recuperación', ayuda: 'Tiempo para usar el código que recupera la contraseña.', grupo: 'Correo y seguridad', unidad: 'minutos', minimo: 1 },
  HorasTokenVerificacion: { etiqueta: 'Vigencia del enlace de activación', ayuda: 'Tiempo para activar una cuenta desde el correo.', grupo: 'Correo y seguridad', unidad: 'horas', minimo: 1 }
};

export function definicionParametro(parametro: Pick<IParametro, 'clave' | 'descripcion'>): IDefinicionParametro {
  return DEFINICIONES_PARAMETROS[parametro.clave]
    ?? { etiqueta: parametro.clave, ayuda: parametro.descripcion ?? '', grupo: 'Otros' };
}

const PATRON_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// vacío si la api lo aceptaría
export function validarValorParametro(parametro: Pick<IParametro, 'clave' | 'tipoDato' | 'descripcion'>, valor: string): string {
  const texto = valor.trim();
  const definicion = definicionParametro(parametro);
  if (!texto) {
    return 'Escriba un valor.';
  }
  if (texto.length > 100) {
    return 'El valor admite hasta 100 caracteres.';
  }
  switch (parametro.tipoDato) {
    case 'Decimal': {
      if (!/^-?\d+(\.\d+)?$/.test(texto)) {
        return 'Escriba un número; use punto para los decimales.';
      }
      if ((parametro.clave === 'TodoIncluidoAdultoPorNoche' || parametro.clave === 'TodoIncluidoNinoPorNoche')
          && !/^\d+(\.\d{1,2})?$/.test(texto)) {
        return 'La tarifa admite como máximo dos decimales.';
      }
      const numero = Number(texto);
      if (definicion.minimo !== undefined && numero < definicion.minimo || definicion.maximo !== undefined && numero > definicion.maximo) {
        return `Debe estar entre ${definicion.minimo ?? 0} y ${definicion.maximo ?? 100}.`;
      }
      return '';
    }
    case 'Entero': {
      if (!/^-?\d+$/.test(texto) || !Number.isSafeInteger(Number(texto))) {
        return 'Escriba un número entero, sin decimales.';
      }
      if (definicion.minimo !== undefined && Number(texto) < definicion.minimo) {
        return definicion.minimo === 0 ? 'No puede ser negativo.' : `Debe ser al menos ${definicion.minimo}.`;
      }
      return '';
    }
    case 'Hora':
      return /^([01]\d|2[0-3]):[0-5]\d$/.test(texto) ? '' : 'Indique la hora con formato HH:mm, por ejemplo 15:00.';
    default:
      return definicion.esCorreo && !PATRON_CORREO.test(texto) ? 'Escriba un correo válido.' : '';
  }
}

// ej: 16 %, 30 noches, 15:00
export function valorLegible(parametro: Pick<IParametro, 'clave' | 'valor' | 'descripcion'>): string {
  const unidad = definicionParametro(parametro).unidad;
  if (!unidad) {
    return parametro.valor;
  }
  return unidad === '%' ? `${parametro.valor} %` : `${parametro.valor} ${unidad}`;
}

export interface ITemporada {
  id: number;
  nombre: string;
  // AAAA-MM-DD, la final se incluye
  fechaInicio: string;
  fechaFin: string;
  porcentajeRecargo: number;
  activo: boolean;
}

export type EstadoVigencia = 'vigente' | 'programado' | 'finalizado' | 'inactivo';

export const NOMBRES_VIGENCIA: Readonly<Record<EstadoVigencia, string>> = {
  vigente: 'Vigente', programado: 'Programado', finalizado: 'Finalizado', inactivo: 'Inactivo'
};

// sin fechas siempre está vigente
export function estadoVigencia(registro: { activo: boolean; fechaInicio: string | null; fechaFin: string | null }, hoy = fechaIso(new Date())): EstadoVigencia {
  if (!registro.activo) {
    return 'inactivo';
  }
  if (registro.fechaInicio && hoy < registro.fechaInicio) {
    return 'programado';
  }
  if (registro.fechaFin && hoy > registro.fechaFin) {
    return 'finalizado';
  }
  return 'vigente';
}

// temporadas activas que se cruzan con la indicada
export function temporadasTraslapadas(temporada: Pick<ITemporada, 'id' | 'fechaInicio' | 'fechaFin'>, todas: readonly ITemporada[]): ITemporada[] {
  return todas.filter(otra => otra.activo && otra.id !== temporada.id
    && otra.fechaInicio <= temporada.fechaFin && temporada.fechaInicio <= otra.fechaFin);
}

export type TipoDescuento = 'Porcentaje' | 'MontoFijo';
export type AmbitoDescuento = 'Hospedaje' | 'Restaurante' | 'Ambos';

export interface IDescuento {
  id: number;
  nombre: string;
  // null si el descuento se asigna directo al cliente
  codigo: string | null;
  tipo: TipoDescuento;
  valor: number;
  aplicaA: AmbitoDescuento;
  fechaInicio: string | null;
  fechaFin: string | null;
  activo: boolean;
}

export const AMBITOS_DESCUENTO: readonly { id: AmbitoDescuento; nombre: string }[] = [
  { id: 'Hospedaje', nombre: 'Hospedaje' },
  { id: 'Restaurante', nombre: 'Restaurante' },
  { id: 'Ambos', nombre: 'Hospedaje y restaurante' }
];

export function nombreAmbito(id: string): string {
  return AMBITOS_DESCUENTO.find(ambito => ambito.id === id)?.nombre ?? id;
}

export type ResultadoAuditoria = 'Exito' | 'Fallido' | 'Denegado';

export interface IAuditoria {
  id: number;
  usuarioId: number | null;
  // viene armado de la api para quien no puede leer usuarios
  usuarioNombre?: string | null;
  accion: string;
  entidad: string;
  entidadId: number | null;
  resultado: ResultadoAuditoria | string;
  // utc, la api la manda sin zona
  fechaUtc: string;
}

const NOMBRES_ACCION: Readonly<Record<string, string>> = {
  Login: 'Inició sesión',
  PagarAnticipoSimulado: 'Pagó el anticipo desde la app',
  PagarSaldoSimulado: 'Pagó el saldo desde la app',
  PagarPedidoSimulado: 'Pagó un pedido desde la app',
  Logout: 'Cerró sesión',
  CrearReservacion: 'Creó una reservación',
  ModificarReservacion: 'Modificó una reservación',
  CancelarReservacion: 'Canceló una reservación',
  CheckIn: 'Registró una entrada (check-in)',
  CheckOut: 'Registró una salida (check-out)',
  RegistrarAbono: 'Registró un abono',
  ReversarAbono: 'Reversó un abono',
  RegistrarAjuste: 'Registró un ajuste de cuenta',
  PagarPedido: 'Cobró un pedido',
  CambiarEstadoHabitacion: 'Cambió el estado de una habitación',
  CambiarEstadoUsuario: 'Cambió el estado de un usuario',
  CrearUsuario: 'Creó un usuario',
  ModificarUsuario: 'Modificó un usuario',
  AsignarRol: 'Asignó un rol',
  QuitarRol: 'Quitó un rol',
  AsignarPermiso: 'Agregó un permiso a un rol',
  QuitarPermiso: 'Quitó un permiso de un rol',
  ActualizarPerfilPropio: 'Actualizó su perfil',
  ConfigurarContrasenaDesarrollo: 'Configuró las contraseñas de desarrollo'
};

const NOMBRES_ENTIDAD: Readonly<Record<string, string>> = {
  Reservacion: 'Reservación', Habitacion: 'Habitación', Usuario: 'Usuario', Pedido: 'Pedido', Abono: 'Abono', Rol: 'Rol', Cliente: 'Cliente'
};

export const NOMBRES_RESULTADO: Readonly<Record<string, string>> = { Exito: 'Éxito', Fallido: 'Fallido', Denegado: 'Denegado' };

// EnLimpieza → En limpieza
export function separarPalabras(texto: string): string {
  const palabras = texto.replace(/([a-záéíóúñ])([A-ZÁÉÍÓÚÑ])/g, '$1 $2').toLowerCase();
  return palabras.charAt(0).toUpperCase() + palabras.slice(1);
}

export function nombreAccion(accion: string, resultado = 'Exito'): string {
  if (accion === 'Login' && resultado !== 'Exito') {
    return 'Intentó iniciar sesión';
  }
  return NOMBRES_ACCION[accion] ?? separarPalabras(accion);
}

export function nombreEntidad(entidad: string): string {
  return NOMBRES_ENTIDAD[entidad] ?? separarPalabras(entidad);
}

export function fechaUtc(texto: string): Date {
  return new Date(/[zZ]|[+-]\d\d:\d\d$/.test(texto) ? texto : `${texto}Z`);
}

export type TipoColumna = 'texto' | 'numero' | 'moneda' | 'fecha' | 'fechaHora' | 'booleano' | 'minutos';

export interface IColumnaReporte {
  campo: string;
  titulo: string;
  tipo: TipoColumna;
}

export interface IDefinicionReporte {
  id: string;
  titulo: string;
  descripcion: string;
  grupo: string;
  // ruta dentro de /api/Reportes
  ruta: string;
  permiso: string;
  columnas: readonly IColumnaReporte[];
  orden: { campo: string; descendente: boolean };
}

export type FilaReporte = Record<string, string | number | boolean | null>;

const col = (campo: string, titulo: string, tipo: TipoColumna = 'texto'): IColumnaReporte => ({ campo, titulo, tipo });

export const REPORTES: readonly IDefinicionReporte[] = [
  {
    id: 'ocupacion', titulo: 'Ocupación actual', grupo: 'Operación', ruta: 'ocupacion-actual', permiso: 'Reportes.Ver',
    descripcion: 'Cuántas habitaciones hay en cada estado en este momento.',
    columnas: [col('estado', 'Estado'), col('cantidad', 'Habitaciones', 'numero')],
    orden: { campo: 'cantidad', descendente: true }
  },
  {
    id: 'reservaciones', titulo: 'Reservaciones', grupo: 'Operación', ruta: 'reservaciones-detalle', permiso: 'Reportes.Ver',
    descripcion: 'Todas las reservaciones con su habitación, montos y saldo pendiente.',
    columnas: [
      col('codigo', 'Código'), col('cliente', 'Cliente'), col('habitacion', 'Habitación'), col('tipoHabitacion', 'Tipo'),
      col('fechaInicio', 'Entrada', 'fecha'), col('fechaFin', 'Salida', 'fecha'), col('noches', 'Noches', 'numero'),
      col('estado', 'Estado'), col('total', 'Total', 'moneda'), col('saldo', 'Saldo', 'moneda')
    ],
    orden: { campo: 'fechaInicio', descendente: true }
  },
  {
    id: 'ingresos', titulo: 'Ingresos por mes', grupo: 'Finanzas', ruta: 'ingresos-por-mes', permiso: 'Reportes.Ver',
    descripcion: 'Lo cobrado cada mes, separado por método de pago y origen.',
    columnas: [col('periodo', 'Mes'), col('origen', 'Origen'), col('metodoPago', 'Método de pago'), col('total', 'Total', 'moneda')],
    orden: { campo: 'periodo', descendente: true }
  },
  {
    id: 'estado-cuenta', titulo: 'Estado de cuenta', grupo: 'Finanzas', ruta: 'estado-cuenta', permiso: 'Reportes.Ver',
    descripcion: 'Cada cuenta por cobrar con lo abonado y el saldo.',
    columnas: [
      col('pagoId', 'Cuenta', 'numero'), col('cliente', 'Cliente'), col('concepto', 'Concepto'), col('montoTotal', 'Total', 'moneda'),
      col('totalAbonado', 'Abonado', 'moneda'), col('saldo', 'Saldo', 'moneda'), col('cantidadAbonos', 'Abonos', 'numero'),
      col('estadoPago', 'Estado'), col('fechaActualizacion', 'Actualizado', 'fechaHora')
    ],
    orden: { campo: 'pagoId', descendente: true }
  },
  {
    id: 'facturas', titulo: 'Facturas por concepto', grupo: 'Finanzas', ruta: 'factura-concepto', permiso: 'Reportes.Ver',
    descripcion: 'Las líneas de cada factura emitida.',
    columnas: [
      col('numeroFactura', 'Factura'), col('fechaEmision', 'Emitida', 'fecha'), col('cliente', 'Cliente'), col('reservacion', 'Reservación'),
      col('tipoConcepto', 'Concepto'), col('descripcion', 'Descripción'), col('cantidad', 'Cantidad', 'numero'),
      col('precioUnitario', 'Precio', 'moneda'), col('subtotal', 'Subtotal', 'moneda')
    ],
    orden: { campo: 'fechaEmision', descendente: true }
  },
  {
    id: 'abonos', titulo: 'Abonos por factura', grupo: 'Finanzas', ruta: 'factura-abono', permiso: 'Reportes.Ver',
    descripcion: 'Los pagos recibidos para cada factura y el saldo que queda.',
    columnas: [
      col('numeroFactura', 'Factura'), col('fechaAbono', 'Fecha', 'fechaHora'), col('metodoPago', 'Método'), col('referencia', 'Referencia'),
      col('monto', 'Monto', 'moneda'), col('estado', 'Estado del abono'), col('totalFactura', 'Total factura', 'moneda'), col('saldo', 'Saldo', 'moneda')
    ],
    orden: { campo: 'fechaAbono', descendente: true }
  },
  {
    id: 'platillos', titulo: 'Platillos más vendidos', grupo: 'Restaurante', ruta: 'platillos-mas-vendidos', permiso: 'Reportes.Ver',
    descripcion: 'Unidades vendidas y lo facturado por cada platillo.',
    columnas: [col('nombre', 'Platillo'), col('categoria', 'Categoría'), col('cantidadVendida', 'Vendidos', 'numero'), col('totalVendido', 'Total vendido', 'moneda')],
    orden: { campo: 'cantidadVendida', descendente: true }
  },
  {
    id: 'tiempos', titulo: 'Tiempos de preparación', grupo: 'Restaurante', ruta: 'tiempos-preparacion', permiso: 'Reportes.Ver',
    descripcion: 'Minutos reales que tardó la cocina frente a lo estimado.',
    columnas: [
      col('pedidoId', 'Pedido', 'numero'), col('inicioPreparacion', 'Inicio', 'fechaHora'), col('listo', 'Listo', 'fechaHora'),
      col('minutosEstimados', 'Estimado', 'minutos'), col('minutosReales', 'Real', 'minutos'), col('diferencia', 'Diferencia', 'minutos')
    ],
    orden: { campo: 'pedidoId', descendente: true }
  },
  {
    id: 'correos', titulo: 'Historial de correos', grupo: 'Sistema', ruta: 'historial-correo', permiso: 'Reportes.Ver',
    descripcion: 'Correos enviados y recibidos, con su estado de entrega.',
    columnas: [
      col('fechaRegistro', 'Registrado', 'fechaHora'), col('direccion', 'Dirección'), col('tipo', 'Tipo'), col('destinatario', 'Destinatario'),
      col('asunto', 'Asunto'), col('estado', 'Estado'), col('intentos', 'Intentos', 'numero'), col('mensajeError', 'Error')
    ],
    orden: { campo: 'fechaRegistro', descendente: true }
  },
  {
    id: 'usuarios-permisos', titulo: 'Usuarios y permisos', grupo: 'Sistema', ruta: 'usuario-permiso', permiso: 'Usuarios.Gestionar',
    descripcion: 'Qué permisos recibe cada usuario por medio de sus roles.',
    columnas: [col('nombreUsuario', 'Usuario'), col('email', 'Correo'), col('rol', 'Rol'), col('permiso', 'Permiso')],
    orden: { campo: 'nombreUsuario', descendente: false }
  },
  {
    id: 'estado-usuarios', titulo: 'Estado de las cuentas', grupo: 'Sistema', ruta: 'estado-usuario', permiso: 'Usuarios.Gestionar',
    descripcion: 'Usuarios y clientes con su estado y si pueden entrar al sistema.',
    columnas: [
      col('tipoRegistro', 'Tipo'), col('identificador', 'Usuario o correo'), col('nombreCompleto', 'Nombre'),
      col('numeroIdentificacion', 'Identificación'), col('estado', 'Estado'), col('permiteAcceso', 'Puede entrar', 'booleano')
    ],
    orden: { campo: 'nombreCompleto', descendente: false }
  }
];

const NOMBRES_MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

export function prepararFilas(reporte: IDefinicionReporte, filas: FilaReporte[]): FilaReporte[] {
  if (reporte.id === 'ingresos') {
    return filas.map(fila => {
      const anio = Number(fila['anio']);
      const mes = Number(fila['mes']);
      const periodo = anio && mes ? `${anio}-${String(mes).padStart(2, '0')}` : '';
      return { ...fila, periodo };
    });
  }
  if (reporte.id === 'tiempos') {
    return filas.map(fila => {
      const reales = fila['minutosReales'];
      const estimados = fila['minutosEstimados'];
      const diferencia = typeof reales === 'number' && typeof estimados === 'number' ? reales - estimados : null;
      return { ...fila, diferencia };
    });
  }
  return filas;
}

// 2026-12 → diciembre 2026
export function nombrePeriodo(periodo: string): string {
  const [anio, mes] = periodo.split('-').map(Number);
  return anio && mes ? `${NOMBRES_MES[mes - 1]} ${anio}` : periodo;
}

// vacíos al final, números como números y textos sin importar tildes
export function compararValores(a: FilaReporte[string], b: FilaReporte[string]): number {
  const vacioA = a === null || a === undefined || a === '';
  const vacioB = b === null || b === undefined || b === '';
  if (vacioA || vacioB) {
    return vacioA === vacioB ? 0 : vacioA ? 1 : -1;
  }
  if (typeof a === 'number' && typeof b === 'number') {
    return a - b;
  }
  if (typeof a === 'boolean' && typeof b === 'boolean') {
    return Number(a) - Number(b);
  }
  return String(a).localeCompare(String(b), 'es', { sensitivity: 'base', numeric: true });
}

// punto y coma y bom para que excel en español lo abra con tildes
export function generarCsv(columnas: readonly IColumnaReporte[], filas: readonly FilaReporte[], formatear: (columna: IColumnaReporte, fila: FilaReporte) => string): string {
  const escapar = (valor: string) => /[";\n\r]/.test(valor) ? `"${valor.replace(/"/g, '""')}"` : valor;
  const lineas = [
    columnas.map(columna => escapar(columna.titulo)).join(';'),
    ...filas.map(fila => columnas.map(columna => escapar(formatear(columna, fila))).join(';'))
  ];
  return '\uFEFF' + lineas.join('\r\n');
}
