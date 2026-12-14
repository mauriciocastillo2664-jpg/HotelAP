import { Routes } from '@angular/router';
import { personalGuard, accesoHuespedGuard, huespedGuard, permisoHuespedGuard } from './guards/huesped.guard';

export const routes: Routes = [
  {
    path: 'personal',
    canActivate: [personalGuard],
    loadComponent: () => import('./pages/personal/personal.component').then(m => m.PersonalComponent)
  },
  {
    path: 'reanudar-sesion',
    loadComponent: () => import('./pages/reanudar-sesion/reanudar-sesion.component')
      .then(modulo => modulo.ReanudarSesionComponent)
  },
  {
    path: 'registro',
    title: 'Registro de clientes | Palmera Dorada',
    loadComponent: () => import('./pages/registro/registro.component').then(modulo => modulo.RegistroComponent)
  },
  {
    path: 'reenviar-activacion',
    title: 'Activar cuenta | Palmera Dorada',
    loadComponent: () => import('./pages/reenviar-activacion/reenviar-activacion.component').then(modulo => modulo.ReenviarActivacionComponent)
  },
  {
    path: 'login',
    canActivate: [accesoHuespedGuard],
    loadComponent: () => import('./pages/login/login.component').then(m => m.LoginComponent)
  },
  {
    path: 'recuperar-contrasena',
    loadComponent: () => import('./pages/recuperar-contrasena/recuperar-contrasena.component').then(m => m.RecuperarContrasenaComponent)
  },
  { path: 'restablecer-contrasena', redirectTo: 'recuperar-contrasena' },
  {
    path: 'activar-cuenta',
    loadComponent: () => import('./pages/activar-cuenta/activar-cuenta.component').then(m => m.ActivarCuentaComponent)
  },
  {
    path: '',
    canActivate: [huespedGuard],
    canActivateChild: [huespedGuard],
    loadComponent: () => import('./layouts/huesped-layout.component').then(m => m.HuespedLayoutComponent),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'inicio' },
      {
        path: 'mesas',
        canActivate: [permisoHuespedGuard],
        data: { permiso: 'Pedidos.Propios' },
        loadComponent: () => import('./pages/mesas/mesas.component').then(modulo => modulo.MesasComponent)
      },
      {
        path: 'restaurante',
        canActivate: [permisoHuespedGuard],
        data: { permiso: 'Pedidos.Propios' },
        loadComponent: () => import('./pages/restaurante/restaurante.component').then(m => m.RestauranteComponent)
      },
      {
        path: 'reservar',
        canActivate: [permisoHuespedGuard],
        data: { permiso: 'Reservaciones.Propias', reservar: true },
        title: 'Reservar habitación | Palmera Dorada',
        loadComponent: () => import('./pages/mis-reservaciones/mis-reservaciones.component')
          .then(modulo => modulo.MisReservacionesComponent)
      },
      {
        path: 'habitaciones',
        canActivate: [permisoHuespedGuard],
        data: { permiso: 'Habitaciones.Leer' },
        title: 'Habitaciones | Palmera Dorada',
        loadComponent: () => import('./pages/habitaciones/habitaciones.component')
          .then(modulo => modulo.HabitacionesComponent)
      },
      { path: 'inicio', loadComponent: () => import('./pages/inicio/inicio.component').then(m => m.InicioComponent) },
      {
        path: 'reservaciones',
        canActivate: [permisoHuespedGuard],
        data: { permiso: 'Reservaciones.Propias' },
        loadComponent: () => import('./pages/mis-reservaciones/mis-reservaciones.component').then(m => m.MisReservacionesComponent)
      },
      {
        path: 'pedidos',
        canActivate: [permisoHuespedGuard],
        data: { permiso: 'Pedidos.Propios' },
        loadComponent: () => import('./pages/mis-pedidos/mis-pedidos.component').then(m => m.MisPedidosComponent)
      },
      {
        path: 'perfil',
        canActivate: [permisoHuespedGuard],
        data: { permiso: 'Perfil.Propio' },
        loadComponent: () => import('./pages/perfil/perfil.component').then(m => m.PerfilComponent)
      }
    ]
  },
  { path: '**', redirectTo: 'inicio' }
];
