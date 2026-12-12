export interface ISolicitarRecuperacion {
  identificador: string;
}

export interface IRestablecerContrasena {
  identificador: string;
  codigo: string;
  nuevaContrasena: string;
}
