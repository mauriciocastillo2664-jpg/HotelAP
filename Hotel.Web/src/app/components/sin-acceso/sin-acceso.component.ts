import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ArrowLeft, LucideAngularModule, ShieldAlert } from 'lucide-angular';

@Component({
  selector: 'app-sin-acceso',
  standalone: true,
  imports: [RouterLink, LucideAngularModule],
  template: `
    <section class="aviso-acceso" aria-labelledby="sin-acceso-titulo">
      <span class="icono">
        <lucide-icon [img]="iconoAviso" [size]="28" aria-hidden="true"></lucide-icon>
      </span>
      <h1 id="sin-acceso-titulo">Acceso no disponible</h1>
      <p>La dirección no existe o tu cuenta no tiene permiso para acceder.</p>
      <a class="button button-primary" routerLink="/inicio">
        <lucide-icon [img]="iconoVolver" [size]="18" aria-hidden="true"></lucide-icon>
        Volver al inicio
      </a>
    </section>
  `,
  styles: `
    .aviso-acceso {
      max-width: 520px;
      margin: 24px auto;
      padding: 36px 32px;
      border: 1px solid var(--color-border);
      border-top: 4px solid var(--color-accent);
      border-radius: var(--radius-lg);
      background: var(--color-surface);
      box-shadow: var(--shadow-panel);
      text-align: center;
    }

    .icono {
      display: inline-grid;
      width: 56px;
      height: 56px;
      place-items: center;
      border-radius: 50%;
      color: var(--color-danger);
      background: var(--color-danger-soft);
    }

    h1 {
      margin: 16px 0 8px;
      color: var(--color-dark);
      font-size: 26px;
    }

    p {
      margin: 0 0 24px;
      color: var(--color-muted);
      line-height: 1.6;
    }
  `
})
export class SinAccesoComponent {
  readonly iconoAviso = ShieldAlert;
  readonly iconoVolver = ArrowLeft;
}
