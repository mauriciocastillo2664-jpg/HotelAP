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
        path: 'modulos/mis-reservaciones',
        data: { modulo: 'mis-reservaciones' },
        canActivate: [permisoGuard],
        title: 'Mis reservaciones | Palmera Dorada',
        loadComponent: () => import('./components/mis-reservaciones/mis-reservaciones.component')
          .then(modulo => modulo.MisReservacionesComponent)
      },
      {
        path: 'modulos/mis-pedidos',
        data: { modulo: 'mis-pedidos' },
        canActivate: [permisoGuard],
        title: 'Mis pedidos | Palmera Dorada',
        loadComponent: () => import('./components/mis-pedidos/mis-pedidos.component').then(modulo => modulo.MisPedidosComponent)
      },
      {
        path: 'modulos/clientes',
        data: { modulo: 'clientes' },
        canActivate: [permisoGuard],
        title: 'Clientes | Palmera Dorada',
        loadComponent: () => import('./components/clientes/clientes.component').then(modulo => modulo.ClientesComponent)
      },
      {
        path: 'modulos/reservaciones',
        data: { modulo: 'reservaciones' },
        canActivate: [permisoGuard],
        title: 'Reservaciones | Palmera Dorada',
        loadComponent: () => import('./components/reservaciones/reservaciones.component')
          .then(modulo => modulo.ReservacionesComponent)
      },
      {
        path: 'modulos/crear-reservacion',
        data: { modulo: 'crear-reservacion' },
        canActivate: [permisoGuard],
        title: 'Nueva reservación | Palmera Dorada',
        loadComponent: () => import('./components/crear-reservacion/crear-reservacion.component')
          .then(modulo => modulo.CrearReservacionComponent)
      },
      {
        path: 'modulos/entradas',
        data: { modulo: 'entradas' },
        canActivate: [permisoGuard],
        title: 'Registrar entrada | Palmera Dorada',
        loadComponent: () => import('./components/entradas/entradas.component')
          .then(modulo => modulo.EntradasComponent)
      },
      {
        path: 'modulos/salidas',
        data: { modulo: 'salidas' },
        canActivate: [permisoGuard],
        title: 'Registrar salida | Palmera Dorada',
        loadComponent: () => import('./components/salidas/salidas.component')
          .then(modulo => modulo.SalidasComponent)
      },
      {
        path: 'modulos/pagos',
        data: { modulo: 'pagos' },
        canActivate: [permisoGuard],
        title: 'Pagos | Palmera Dorada',
        loadComponent: () => import('./components/pagos/pagos.component')
          .then(modulo => modulo.PagosComponent)
      },
      {
        path: 'modulos/registrar-pago',
        data: { modulo: 'registrar-pago' },
        canActivate: [permisoGuard],
        title: 'Registrar pago | Palmera Dorada',
        loadComponent: () => import('./components/registrar-pago/registrar-pago.component')
          .then(modulo => modulo.RegistrarPagoComponent)
      },
      {
        path: 'modulos/facturas',
        data: { modulo: 'facturas' },
        canActivate: [permisoGuard],
        title: 'Facturas | Palmera Dorada',
        loadComponent: () => import('./components/facturas/facturas.component')
          .then(modulo => modulo.FacturasComponent)
      },
      {
        path: 'modulos/cargos',
        data: { modulo: 'cargos' },
        canActivate: [permisoGuard],
        title: 'Cargos adicionales | Palmera Dorada',
        loadComponent: () => import('./components/cargos/cargos.component')
          .then(modulo => modulo.CargosComponent)
      },
      {
        path: 'modulos/ajustes',
        data: { modulo: 'ajustes' },
        canActivate: [permisoGuard],
        title: 'Autorizar ajustes | Palmera Dorada',
        loadComponent: () => import('./components/ajustes/ajustes.component')
          .then(modulo => modulo.AjustesComponent)
      },
      {
        path: 'modulos/crear-pedido',
        data: { modulo: 'crear-pedido' },
        canActivate: [permisoGuard],
        title: 'Realizar pedido | Palmera Dorada',
        loadComponent: () => import('./components/crear-pedido/crear-pedido.component')
          .then(modulo => modulo.CrearPedidoComponent)
      },
      {
        path: 'modulos/pedidos',
        data: { modulo: 'pedidos' },
        canActivate: [permisoGuard],
        title: 'Pedidos de cocina | Palmera Dorada',
        loadComponent: () => import('./components/pedidos/pedidos.component')
          .then(modulo => modulo.PedidosComponent)
      },
      {
        path: 'modulos/menu',
        data: { modulo: 'menu' },
        canActivate: [permisoGuard],
        title: 'Menú del restaurante | Palmera Dorada',
        loadComponent: () => import('./components/menu-restaurante/menu-restaurante.component')
          .then(modulo => modulo.MenuRestauranteComponent)
      },
      {
        path: 'modulos/habitaciones',
        data: { modulo: 'habitaciones' },
        canActivate: [permisoGuard],
        title: 'Habitaciones | Palmera Dorada',
        loadComponent: () => import('./components/habitaciones/habitaciones.component')
          .then(modulo => modulo.HabitacionesComponent)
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
        path: 'modulos/configuracion',
        data: { modulo: 'configuracion' },
        canActivate: [permisoGuard],
        title: 'Configuración | Palmera Dorada',
        loadComponent: () => import('./components/configuracion/configuracion.component')
          .then(modulo => modulo.ConfiguracionComponent)
      },
      {
        path: 'modulos/descuentos',
        data: { modulo: 'descuentos' },
        canActivate: [permisoGuard],
        title: 'Descuentos | Palmera Dorada',
        loadComponent: () => import('./components/descuentos/descuentos.component')
          .then(modulo => modulo.DescuentosComponent)
      },
      {
        path: 'modulos/reportes',
        data: { modulo: 'reportes' },
        canActivate: [permisoGuard],
        title: 'Reportes | Palmera Dorada',
        loadComponent: () => import('./components/reportes/reportes.component')
          .then(modulo => modulo.ReportesComponent)
      },
      {
        path: 'modulos/auditoria',
        data: { modulo: 'auditoria' },
        canActivate: [permisoGuard],
        title: 'Auditoría | Palmera Dorada',
        loadComponent: () => import('./components/auditoria/auditoria.component')
          .then(modulo => modulo.AuditoriaComponent)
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
