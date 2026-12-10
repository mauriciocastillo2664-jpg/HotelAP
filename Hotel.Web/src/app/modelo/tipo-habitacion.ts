export interface ITipoHabitacion {
  id: number;
  nombre: string;
  descripcion: string | null;
  capacidadAdultos: number;
  capacidadNinos: number;
  // en colones
  precioBasePorNoche: number;
  personasIncluidas: number;
  // por persona extra, en colones
  cargoPersonaAdicional: number;
  activo: boolean;
}
