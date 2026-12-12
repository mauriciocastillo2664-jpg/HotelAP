export interface IRespuesta<T> {
  success: boolean;
  data: T | null;
  error: string;
  estadoHttp: number;
}

export interface IUsuarioAutenticado {
  id: number;
  nombreUsuario: string;
  email: string;
  nombres: string;
  apellidos: string;
  clienteId: number | null;
  roles: string[];
  permisos: string[];
}

export interface ISesionAutenticada {
  accessToken: string;
  accessTokenExpiraUtc: string;
  refreshToken: string;
  refreshTokenExpiraUtc: string;
  usuario: IUsuarioAutenticado;
}
