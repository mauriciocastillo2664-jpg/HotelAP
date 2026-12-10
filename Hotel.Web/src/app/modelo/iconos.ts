import { BedDouble, CircleUserRound, LucideIconData, Settings, UtensilsCrossed, Wallet } from 'lucide-angular';

// icono de cada grupo del menú y del inicio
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
