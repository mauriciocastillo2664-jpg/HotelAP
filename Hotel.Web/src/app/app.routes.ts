import { Routes } from '@angular/router';
import { autenticacionGuard, invitadoGuard } from './auth/autenticacion.guard';
import { permisoGuard } from './auth/permiso.guard';

export const routes: Routes = [
  {
    path: 'activar-cuenta',
    title: 'Activar cuenta | HotelAP',
    loadComponent: () => import('./components/activar-cuenta/activar-cuenta.component').then(modulo => modulo.ActivarCuentaComponent)
  },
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
        path: 'modulos/perfil',
        data: { modulo: 'perfil' },
        canActivate: [permisoGuard],
        title: 'Mi perfil | HotelAP',
        loadComponent: () => import('./components/perfil/perfil.component').then(modulo => modulo.PerfilComponent)
      },
      {
        path: 'modulos/usuarios',
        data: { modulo: 'usuarios' },
        canActivate: [permisoGuard],
        title: 'Usuarios | HotelAP',
        loadComponent: () => import('./components/usuarios/usuarios.component').then(modulo => modulo.UsuariosComponent)
      },
      {
        path: 'modulos/roles',
        data: { modulo: 'roles' },
        canActivate: [permisoGuard],
        title: 'Roles | HotelAP',
        loadComponent: () => import('./components/roles/roles.component').then(modulo => modulo.RolesComponent)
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
