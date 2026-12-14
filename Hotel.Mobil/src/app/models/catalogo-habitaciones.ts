export interface IOpcionCatalogo {
  id: number;
  nombre: string;
}

export interface IFiltrosCatalogo {
  tipos: IOpcionCatalogo[];
  amenidades: IOpcionCatalogo[];
  maximoNoches: number;
}

export interface IConsultaCatalogo {
  fechaInicio: string;
  fechaFin: string;
  cantidadAdultos: number;
  cantidadNinos: number;
  tipoHabitacionId: number | null;
  habitacionId?: number;
  precioMinimo: number | null;
  precioMaximo: number | null;
  amenidadIds: number[];
  orden: 'tarifa-asc' | 'tarifa-desc' | 'capacidad' | 'disponibilidad';
}

export interface IHabitacionCatalogo {
  id: number;
  numero: string;
  piso: number;
  tipoHabitacionId: number;
  tipo: string;
  descripcion: string | null;
  capacidadAdultos: number;
  capacidadNinos: number;
  precioBasePorNoche: number;
  tarifaPorNoche: number;
  noches: number;
  costoSinImpuestos: number;
  fotoPrincipal: string | null;
  amenidades: IOpcionCatalogo[];
}

export interface IPaginaCatalogo {
  pagina: number;
  tamanoPagina: number;
  totalRegistros: number;
  habitaciones: IHabitacionCatalogo[];
}

export interface IFotoCatalogo {
  id: number;
  url: string;
  descripcion: string | null;
  esPrincipal: boolean;
  esReferencial: boolean;
}

export interface IDetalleHabitacionCatalogo {
  id: number;
  numero: string;
  tipo: string;
  descripcion: string | null;
  capacidadAdultos: number;
  capacidadNinos: number;
  amenidades: IOpcionCatalogo[];
  fotos: IFotoCatalogo[];
}
