import { Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { MENU_PRINCIPAL } from '../../modelo/menu';

@Component({
  selector: 'app-modulo',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './modulo.component.html',
  styleUrl: './modulo.component.css'
})
export class ModuloComponent {
  private readonly ruta = inject(ActivatedRoute);
  readonly opcion = toSignal(this.ruta.paramMap.pipe(
    map(parametros => MENU_PRINCIPAL.find(item => item.ruta === parametros.get('modulo')))
  ));
}
