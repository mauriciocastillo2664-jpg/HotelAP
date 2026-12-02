import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AutenticacionService } from '../services/autenticacion.service';

export const autenticacionGuard: CanActivateFn = () => {
  const autenticacion = inject(AutenticacionService);
  const router = inject(Router);
  return autenticacion.autenticado() || router.createUrlTree(['/login']);
};

export const invitadoGuard: CanActivateFn = () => {
  const autenticacion = inject(AutenticacionService);
  const router = inject(Router);
  return !autenticacion.autenticado() || router.createUrlTree(['/inicio']);
};
