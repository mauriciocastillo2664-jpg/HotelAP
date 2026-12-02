import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-sin-acceso',
  standalone: true,
  imports: [RouterLink],
  template: `
    <section class="aviso-acceso">
      <h1>Acceso no disponible</h1>
      <p>La dirección no existe o tu cuenta no tiene permiso para acceder.</p>
      <a routerLink="/inicio">Volver al inicio</a>
    </section>
  `,
  styles: `.aviso-acceso { padding: 32px; } a { color: #176653; }`
})
export class SinAccesoComponent {}
