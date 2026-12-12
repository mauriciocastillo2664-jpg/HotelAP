import { Component, Input, OnChanges } from '@angular/core';
import { IFotoCatalogo } from '../../models/catalogo-habitaciones';
import { FotoHabitacionComponent } from '../foto-habitacion/foto-habitacion.component';

@Component({
  selector: 'app-galeria-habitacion',
  standalone: true,
  imports: [FotoHabitacionComponent],
  template: `
    @if (actual; as foto) {
      <figure>
        <app-foto-habitacion [ruta]="foto.url" [descripcion]="foto.descripcion || 'Fotografía de la habitación'" />
        <figcaption aria-live="polite">{{ foto.descripcion || 'Habitación del hotel' }}
          @if (foto.esReferencial)
          {
              <span>Imagen referencial</span>
          }
        </figcaption>
      </figure>
      @if (fotos.length > 1) {
        <div class="controles">
          <button type="button" class="button button-secondary" (click)="mover(-1)" aria-label="Fotografía anterior">Anterior</button>
          <span aria-live="polite">{{ indice + 1 }} de {{ fotos.length }}</span>
          <button type="button" class="button button-secondary" (click)="mover(1)" aria-label="Fotografía siguiente">Siguiente</button>
        </div>
      }
    } @else { <p>No hay fotografías cargadas para esta habitación.</p> }
  `,
  styles: `
    figure
    {
        margin: 0;
    }
    figcaption
    {
        padding: 14px 0;
        font-size: 14px;
        line-height: 1.6;
    }
    figcaption span
    {
        display: block;
        font-size: 12px;
        color: #576963;
    }
    .controles
    {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        margin-bottom: 20px;
    }
  `
})
export class GaleriaHabitacionComponent implements OnChanges {
  @Input() fotos: readonly IFotoCatalogo[] = [];
  indice = 0;
  get actual(): IFotoCatalogo | null
  {
      return this.fotos[this.indice] ?? null;
  }
  ngOnChanges(): void
  {
      this.indice = 0;
  }
  mover(direccion: number): void
  {
      this.indice = (this.indice + direccion + this.fotos.length) % this.fotos.length;
  }
}
