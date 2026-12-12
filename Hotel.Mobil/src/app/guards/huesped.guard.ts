import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AutenticacionService } from '../services/autenticacion.service';

export const huespedGuard: CanActivateFn = () => {
  const autenticacion = inject(AutenticacionService);
  const usuario = autenticacion.usuario();
  if (!usuario?.clienteId) {
    return inject(Router).createUrlTree(['/login']);
  }
  return true;
};

export const permisoHuespedGuard: CanActivateFn = ruta => {
  const permiso = ruta.data['permiso'] as string;
  if (inject(AutenticacionService).tienePermiso(permiso)) {
    return true;
  }
  return inject(Router).createUrlTree(['/inicio']);
};
