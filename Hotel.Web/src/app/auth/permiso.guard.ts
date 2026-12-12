import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { MENU_PRINCIPAL, opcionVisible } from '../modelo/menu';
import { AutenticacionService } from '../services/autenticacion.service';

export const permisoGuard: CanActivateFn = ruta => {
  const autenticacion = inject(AutenticacionService);
  const router = inject(Router);
  if (!autenticacion.autenticado()) {
    return router.createUrlTree(['/login']);
  }
  const opcion = MENU_PRINCIPAL.find(item => item.ruta === (ruta.data['modulo'] ?? ruta.paramMap.get('modulo')));
  if (!opcion || !opcionVisible(opcion, autenticacion)) {
    return router.createUrlTree(['/sin-acceso']);
  }
  return true;
};
