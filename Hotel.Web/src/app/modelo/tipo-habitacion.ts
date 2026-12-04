export interface ITipoHabitacion {
  id: number;
  nombre: string;
  descripcion: string | null;
  capacidadAdultos: number;
  capacidadNinos: number;
  /** Precio en colones costarricenses (CRC). */
  precioBasePorNoche: number;
  personasIncluidas: number;
  /** Cargo en colones por cada persona que supere las incluidas. */
  cargoPersonaAdicional: number;
  activo: boolean;
}
