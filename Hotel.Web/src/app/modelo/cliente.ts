export interface ICliente {
  id: number;
  tipoIdentificacionId: number;
  numeroIdentificacion: string;
  nombres: string;
  apellidos: string;
  nacionalidad: string | null;
  email: string;
  telefono: string | null;
  /** Fecha en formato AAAA-MM-DD. */
  fechaNacimiento: string | null;
  preferencias: string | null;
  descuentoId: number | null;
  estadoUsuarioId: number;
  fechaRegistro: string;
  rowVersion: string;
}

/** Datos que el formulario envía al crear o modificar un cliente. */
export type IDatosCliente = Omit<ICliente, 'estadoUsuarioId' | 'fechaRegistro'>;
