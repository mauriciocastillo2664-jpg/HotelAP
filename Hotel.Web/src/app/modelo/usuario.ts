import { IRol } from './rol';

export interface IUsuario {
  id: number;
  tipoIdentificacionId: number;
  numeroIdentificacion: string;
  nombreUsuario: string;
  email: string;
  nombres: string;
  apellidos: string;
  telefono: string | null;
  estadoUsuarioId: number;
  intentosFallidos: number;
  ultimoAcceso: string | null;
  clienteId: number | null;
  fechaCreacion: string;
  rowVersion: string;
  clienteRowVersion: string | null;
  roles: IRol[];
  invitacionPendiente?: boolean;
}

export interface IDatosCuenta {
  tipoIdentificacionId: number;
  numeroIdentificacion: string;
  nombreUsuario: string;
  email: string;
  nombres: string;
  apellidos: string;
  telefono: string | null;
  clienteId: number | null;
}

// la cuenta nace activa sin contraseña conocida; la persona crea la suya con "¿Olvidó su contraseña?"
export interface ICrearUsuario extends IDatosCuenta {
  enviarInvitacion: false;
}

export interface IModificarUsuario extends IDatosCuenta {
  rowVersion: string;
  clienteRowVersion: string | null;
}

export interface ITipoIdentificacion {
  id: number;
  nombre: string;
  formato: string | null;
  activo: boolean;
}

export interface IEstadoUsuario {
  id: number;
  nombre: string;
  descripcion: string | null;
  permiteAcceso: boolean;
}
