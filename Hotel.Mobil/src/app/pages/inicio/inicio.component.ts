import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AutenticacionService } from '../../services/autenticacion.service';

@Component({
  standalone: true,
  imports: [RouterLink],
  templateUrl: './inicio.component.html'
})
export class InicioComponent {
  readonly autenticacion = inject(AutenticacionService);
}
