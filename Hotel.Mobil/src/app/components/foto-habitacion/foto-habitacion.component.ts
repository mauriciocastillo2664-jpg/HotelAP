import { Component, Input, OnChanges, inject } from '@angular/core';
import { FotosHabitacionesService } from '../../services/fotos-habitaciones.service';

@Component({
  selector: 'app-foto-habitacion',
  standalone: true,
  template: `
    @if (direccion && !fallida) {
      <img [src]="direccion" [alt]="descripcion" loading="lazy" decoding="async" referrerpolicy="no-referrer" (error)="fallida = true">
    } @else {
      <div class="sin-foto" role="img" [attr.aria-label]="descripcion + ': fotografía no disponible'">Fotografía no disponible</div>
    }
  `,
  styles: `
    :host { display: block; width: 100%; aspect-ratio: 3 / 2; background: #e7e9df; overflow: hidden; }
    img { display: block; width: 100%; height: 100%; object-fit: cover; }
    .sin-foto { display: grid; place-items: center; width: 100%; height: 100%; padding: 24px; color: #576963; text-align: center; }
  `
})
export class FotoHabitacionComponent implements OnChanges {
  private readonly fotos = inject(FotosHabitacionesService);
  @Input() ruta: string | null = null;
  @Input() descripcion = 'Habitación del hotel';
  direccion: string | null = null;
  fallida = false;

  ngOnChanges(): void {
    this.direccion = this.fotos.resolver(this.ruta);
    this.fallida = false;
  }
}
