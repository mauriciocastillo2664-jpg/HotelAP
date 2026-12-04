import { Routes } from '@angular/router';
import { autenticacionGuard, invitadoGuard } from './auth/autenticacion.guard';
import { permisoGuard } from './auth/permiso.guard';

export const routes: Routes = [
  {
    path: 'activar-cuenta',
    title: 'Activar cuenta | Palmera Dorada',
    loadComponent: () => import('./components/activar-cuenta/activar-cuenta.component').then(modulo => modulo.ActivarCuentaComponent)
  },
  {
    path: 'recuperar-contrasena',
    canActivate: [invitadoGuard],
    title: 'Recuperar contraseña | Palmera Dorada',
    loadComponent: () => import('./components/recuperar-contrasena/recuperar-contrasena.component')
      .then(modulo => modulo.RecuperarContrasenaComponent)
  },
  {
    path: 'restablecer-contrasena',
    title: 'Restablecer contraseña | Palmera Dorada',
    loadComponent: () => import('./components/restablecer-contrasena/restablecer-contrasena.component')
      .then(modulo => modulo.RestablecerContrasenaComponent)
  },
  {
    path: 'login',
    canActivate: [invitadoGuard],
    title: 'Iniciar sesión | Palmera Dorada',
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
        title: 'Inicio | Palmera Dorada',
        loadComponent: () => import('./components/inicio/inicio.component').then(modulo => modulo.InicioComponent)
      },
      {
        path: 'modulos/perfil',
        data: { modulo: 'perfil' },
        canActivate: [permisoGuard],
        title: 'Mi perfil | Palmera Dorada',
        loadComponent: () => import('./components/perfil/perfil.component').then(modulo => modulo.PerfilComponent)
      },
      {
        path: 'modulos/clientes',
        data: { modulo: 'clientes' },
        canActivate: [permisoGuard],
        title: 'Clientes | Palmera Dorada',
        loadComponent: () => import('./components/clientes/clientes.component').then(modulo => modulo.ClientesComponent)
      },
      {
        path: 'modulos/tipos-habitacion',
        data: { modulo: 'tipos-habitacion' },
        canActivate: [permisoGuard],
        title: 'Tipos de habitación | Palmera Dorada',
        loadComponent: () => import('./components/tipos-habitacion/tipos-habitacion.component')
          .then(modulo => modulo.TiposHabitacionComponent)
      },
      {
        path: 'modulos/usuarios',
        data: { modulo: 'usuarios' },
        canActivate: [permisoGuard],
        title: 'Usuarios | Palmera Dorada',
        loadComponent: () => import('./components/usuarios/usuarios.component').then(modulo => modulo.UsuariosComponent)
      },
      {
        path: 'modulos/roles',
        data: { modulo: 'roles' },
        canActivate: [permisoGuard],
        title: 'Roles | Palmera Dorada',
        loadComponent: () => import('./components/roles/roles.component').then(modulo => modulo.RolesComponent)
      },
      {
        path: 'modulos/:modulo',
        canActivate: [permisoGuard],
        runGuardsAndResolvers: 'paramsChange',
        title: 'Mi espacio | Palmera Dorada',
        loadComponent: () => import('./components/modulo/modulo.component').then(modulo => modulo.ModuloComponent)
      },
      {
        path: 'sin-acceso',
        title: 'Acceso no disponible | Palmera Dorada',
        loadComponent: () => import('./components/sin-acceso/sin-acceso.component').then(modulo => modulo.SinAccesoComponent)
      }
    ]
  },
  { path: '**', redirectTo: 'sin-acceso' }
];
