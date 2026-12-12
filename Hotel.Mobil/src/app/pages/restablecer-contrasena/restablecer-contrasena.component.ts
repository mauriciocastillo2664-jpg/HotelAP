import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  standalone: true,
  imports: [RouterLink],
  template: '<p>La recuperación ahora utiliza un código por correo.</p><a routerLink="/recuperar-contrasena">Recuperar contraseña</a>'
})
export class RestablecerContrasenaComponent {}
