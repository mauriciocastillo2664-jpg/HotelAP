import { BedDouble, CircleUserRound, LucideIconData, Settings, UtensilsCrossed, Wallet } from 'lucide-angular';

// Icono que acompaña a cada grupo del menú principal y de las tarjetas del inicio.
const ICONOS_GRUPO: Record<string, LucideIconData> = {
  'Mi cuenta': CircleUserRound,
  'Operación': BedDouble,
  'Finanzas': Wallet,
  'Restaurante': UtensilsCrossed,
  'Administración': Settings
};

export function iconoGrupo(grupo: string): LucideIconData {
  return ICONOS_GRUPO[grupo] ?? Settings;
}
