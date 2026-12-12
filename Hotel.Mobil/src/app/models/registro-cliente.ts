export interface IRegistroCliente {
  tipoIdentificacionId: number;
  numeroIdentificacion: string;
  nombreUsuario: string;
  email: string;
  nombres: string;
  apellidos: string;
  telefono: string | null;
}

export interface ITipoIdentificacionRegistro {
  id: number;
  nombre: string;
}
