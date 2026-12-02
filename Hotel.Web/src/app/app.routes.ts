import { Routes } from '@angular/router';
import { autenticacionGuard, invitadoGuard } from './auth/autenticacion.guard';
import { permisoGuard } from './auth/permiso.guard';

export const routes: Routes = [
  {
    path: 'login',
    canActivate: [invitadoGuard],
    title: 'Iniciar sesión | HotelAP',
    loadComponent: () => import('./components/login/login.component').then(modulo => modulo.LoginComponent)
  },
  {
    path: '',
    canActivate: [autenticacionGuard],
    canActivateChild: [autenticacionGuard],
    loadComponent: () => import('./layouts/main-layout/main-layout.component').then(modulo => modulo.MainLayoutComponent),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'inicio' },
      {
        path: 'inicio',
        title: 'Inicio | HotelAP',
        loadComponent: () => import('./components/inicio/inicio.component').then(modulo => modulo.InicioComponent)
      },
      {
        path: 'modulos/:modulo',
        canActivate: [permisoGuard],
        runGuardsAndResolvers: 'paramsChange',
        title: 'Mi espacio | HotelAP',
        loadComponent: () => import('./components/modulo/modulo.component').then(modulo => modulo.ModuloComponent)
      },
      {
        path: 'sin-acceso',
        title: 'Acceso no disponible | HotelAP',
        loadComponent: () => import('./components/sin-acceso/sin-acceso.component').then(modulo => modulo.SinAccesoComponent)
      }
    ]
  },
  { path: '**', redirectTo: 'sin-acceso' }
];
