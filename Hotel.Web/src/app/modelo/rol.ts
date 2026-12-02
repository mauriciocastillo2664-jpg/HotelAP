export interface IPermiso {
  id: number;
  codigo: string;
  descripcion: string | null;
}

export interface IRol {
  id: number;
  nombre: string;
  descripcion: string | null;
  permisos?: IPermiso[];
}
