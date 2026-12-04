import { Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { ArrowLeft, Hammer, LucideAngularModule } from 'lucide-angular';
import { map } from 'rxjs';
import { MENU_PRINCIPAL } from '../../modelo/menu';

@Component({
  selector: 'app-modulo',
  standalone: true,
  imports: [RouterLink, LucideAngularModule],
  templateUrl: './modulo.component.html',
  styleUrl: './modulo.component.css'
})
export class ModuloComponent {
  private readonly ruta = inject(ActivatedRoute);
  readonly iconoPendiente = Hammer;
  readonly iconoVolver = ArrowLeft;
  readonly opcion = toSignal(this.ruta.paramMap.pipe(
    map(parametros => MENU_PRINCIPAL.find(item => item.ruta === parametros.get('modulo')))
  ));
}
