import type { AutenticacionService } from '../services/autenticacion.service';

export interface IOpcionMenu {
  titulo: string;
  descripcion: string;
  ruta: string;
  permiso?: string;
  grupo: string;
  soloHuesped?: boolean;
}

export const MENU_PRINCIPAL: readonly IOpcionMenu[] = [
  { titulo: 'Mi perfil', descripcion: 'Datos personales y seguridad de su cuenta.', ruta: 'perfil', permiso: 'Perfil.Propio', grupo: 'Mi cuenta' },
  { titulo: 'Mis reservaciones', descripcion: 'Consulta sus próximas visitas al hotel.', ruta: 'mis-reservaciones', permiso: 'Reservaciones.Propias', grupo: 'Mi cuenta', soloHuesped: true },
  { titulo: 'Mis pedidos', descripcion: 'Consulta sus pedidos del restaurante.', ruta: 'mis-pedidos', permiso: 'Pedidos.Propios', grupo: 'Mi cuenta', soloHuesped: true },
  { titulo: 'Clientes', descripcion: 'Información de clientes y huéspedes.', ruta: 'clientes', permiso: 'Clientes.Leer', grupo: 'Operación' },
  { titulo: 'Habitaciones', descripcion: 'Disponibilidad y estado de las habitaciones.', ruta: 'habitaciones', permiso: 'Habitaciones.Leer', grupo: 'Operación' },
  { titulo: 'Reservaciones', descripcion: 'Organización de las reservaciones del hotel.', ruta: 'reservaciones', permiso: 'Reservaciones.Leer', grupo: 'Operación' },
  { titulo: 'Crear reservación', descripcion: 'Preparación de una nueva reservación.', ruta: 'crear-reservacion', permiso: 'Reservaciones.Crear', grupo: 'Operación' },
  { titulo: 'Registrar entrada', descripcion: 'Recepción y registro de huéspedes.', ruta: 'entradas', permiso: 'Estadias.CheckIn', grupo: 'Operación' },
  { titulo: 'Registrar salida', descripcion: 'Cierre de la estadía del huésped.', ruta: 'salidas', permiso: 'Estadias.CheckOut', grupo: 'Operación' },
  { titulo: 'Pagos', descripcion: 'Consulta de los pagos registrados.', ruta: 'pagos', permiso: 'Pagos.Leer', grupo: 'Finanzas' },
  { titulo: 'Registrar pago', descripcion: 'Registro de cobros y abonos.', ruta: 'registrar-pago', permiso: 'Pagos.Registrar', grupo: 'Finanzas' },
  { titulo: 'Facturas', descripcion: 'Consulta de comprobantes de facturación.', ruta: 'facturas', permiso: 'Facturas.Ver', grupo: 'Finanzas' },
  { titulo: 'Cargos adicionales', descripcion: 'Registro de consumos y cargos de la estadía.', ruta: 'cargos', permiso: 'Cargos.Registrar', grupo: 'Finanzas' },
  { titulo: 'Autorizar ajustes', descripcion: 'Revisión y autorización de ajustes de cuenta.', ruta: 'ajustes', permiso: 'Ajustes.Autorizar', grupo: 'Finanzas' },
  { titulo: 'Realizar pedido', descripcion: 'Selección de platillos del restaurante.', ruta: 'crear-pedido', permiso: 'Pedidos.Crear', grupo: 'Restaurante' },
  { titulo: 'Pedidos de cocina', descripcion: 'Preparación y seguimiento de pedidos.', ruta: 'pedidos', permiso: 'Pedidos.Gestionar', grupo: 'Restaurante' },
  { titulo: 'Menú del restaurante', descripcion: 'Administración de platillos y categorías.', ruta: 'menu', permiso: 'Menu.Editar', grupo: 'Restaurante' },
  { titulo: 'Usuarios', descripcion: 'Cuentas de acceso y asignación de roles.', ruta: 'usuarios', permiso: 'Usuarios.Gestionar', grupo: 'Administración' },
  { titulo: 'Roles y permisos', descripcion: 'Permisos de cada rol del hotel.', ruta: 'roles', permiso: 'Usuarios.Gestionar', grupo: 'Administración' },
  { titulo: 'Tipos de habitación', descripcion: 'Capacidad y tarifas base en colones.', ruta: 'tipos-habitacion', permiso: 'Habitaciones.Editar', grupo: 'Administración' },
  { titulo: 'Configuración', descripcion: 'Parámetros generales del hotel.', ruta: 'configuracion', permiso: 'Parametros.Editar', grupo: 'Administración' },
  { titulo: 'Descuentos', descripcion: 'Administración de los descuentos disponibles.', ruta: 'descuentos', permiso: 'Descuentos.Gestionar', grupo: 'Administración' },
  { titulo: 'Reportes', descripcion: 'Consulta de información para supervisión.', ruta: 'reportes', permiso: 'Reportes.Ver', grupo: 'Administración' },
  { titulo: 'Auditoría', descripcion: 'Registro de actividades del sistema.', ruta: 'auditoria', permiso: 'Auditoria.Ver', grupo: 'Administración' }
];

// sin cliente vinculado estas pantallas siempre salen vacías
export function opcionVisible(opcion: IOpcionMenu, autenticacion: AutenticacionService): boolean {
  if (opcion.permiso && !autenticacion.tienePermiso(opcion.permiso)) {
    return false;
  }
  return !opcion.soloHuesped || (autenticacion.usuario()?.clienteId ?? null) !== null;
}
