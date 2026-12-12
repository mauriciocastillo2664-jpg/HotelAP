export interface IPerfil {
  usuarioId: number;
  clienteId: number | null;
  nombreUsuario: string;
  tipoIdentificacionId: number;
  numeroIdentificacion: string;
  nombres: string;
  apellidos: string;
  email: string;
  telefono: string | null;
  nacionalidad: string | null;
  fechaNacimiento: string | null;
  preferencias: string | null;
  usuarioRowVersion: string;
  clienteRowVersion: string | null;
}

export interface IActualizarPerfil {
  nombres: string;
  apellidos: string;
  email: string;
  telefono: string | null;
  nacionalidad: string | null;
  fechaNacimiento: string | null;
  preferencias: string | null;
  usuarioRowVersion: string;
  clienteRowVersion: string | null;
}

export interface ICambiarContrasena {
  contrasenaActual: string;
  nuevaContrasena: string;
}
