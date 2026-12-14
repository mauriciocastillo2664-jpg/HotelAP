import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AutenticacionService } from '../services/autenticacion.service';

export function esPersonalMovil(autenticacion: AutenticacionService): boolean {
  return !!autenticacion.usuario() && !autenticacion.usuario()?.clienteId &&
    (autenticacion.tienePermiso('Pedidos.Gestionar') ||
      (autenticacion.tienePermiso('Habitaciones.Leer') && autenticacion.tienePermiso('Habitaciones.CambiarEstado')));
}

export const personalGuard: CanActivateFn = async () => {
  const autenticacion = inject(AutenticacionService);
  const router = inject(Router);
  await autenticacion.recuperarSesion();
  return esPersonalMovil(autenticacion) || router.createUrlTree(['/login']);
};

export const huespedGuard: CanActivateFn = async () => {
  const autenticacion = inject(AutenticacionService);
  const router = inject(Router);
  await autenticacion.recuperarSesion();
  if (autenticacion.recuperacionPendiente()) {
    return router.createUrlTree(['/reanudar-sesion']);
  }
  return autenticacion.usuario()?.clienteId
    ? true
    : router.createUrlTree(['/login']);
};

export const accesoHuespedGuard: CanActivateFn = async () => {
  const autenticacion = inject(AutenticacionService);
  const router = inject(Router);
  await autenticacion.recuperarSesion();
  if (esPersonalMovil(autenticacion)) {
    return router.createUrlTree(['/personal']);
  }
  if (autenticacion.usuario()?.clienteId) {
    return router.createUrlTree(['/inicio']);
  }
  if (autenticacion.recuperacionPendiente()) {
    return router.createUrlTree(['/reanudar-sesion']);
  }
  return true;
};

export const permisoHuespedGuard: CanActivateFn = (ruta) => {
  const permiso = ruta.data['permiso'] as string;
  if (inject(AutenticacionService).tienePermiso(permiso)) {
    return true;
  }
  return inject(Router).createUrlTree(['/inicio']);
};
