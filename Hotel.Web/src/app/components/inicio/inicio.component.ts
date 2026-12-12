import { Component, computed, inject } from '@angular/core';
import { DashboardComponent } from '../dashboard/dashboard.component';
import { RouterLink } from '@angular/router';
import { ArrowUpRight, LucideAngularModule } from 'lucide-angular';
import { iconoGrupo } from '../../modelo/iconos';
import { MENU_PRINCIPAL, opcionVisible } from '../../modelo/menu';
import { AutenticacionService } from '../../services/autenticacion.service';

@Component({
  selector: 'app-inicio',
  standalone: true,
  imports: [RouterLink, LucideAngularModule, DashboardComponent],
  templateUrl: './inicio.component.html',
  styleUrl: './inicio.component.css'
})
export class InicioComponent {
  readonly autenticacion = inject(AutenticacionService);

  readonly iconoGrupo = iconoGrupo;
  readonly iconoAbrir = ArrowUpRight;

  readonly opciones = computed(() => {
    return MENU_PRINCIPAL.filter(opcion => opcionVisible(opcion, this.autenticacion));
  });
}
