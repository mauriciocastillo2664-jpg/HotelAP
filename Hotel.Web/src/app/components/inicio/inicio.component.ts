import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ArrowUpRight, Info, LucideAngularModule } from 'lucide-angular';
import { iconoGrupo } from '../../modelo/iconos';
import { MENU_PRINCIPAL } from '../../modelo/menu';
import { AutenticacionService } from '../../services/autenticacion.service';

@Component({
  selector: 'app-inicio',
  standalone: true,
  imports: [RouterLink, LucideAngularModule],
  templateUrl: './inicio.component.html',
  styleUrl: './inicio.component.css'
})
export class InicioComponent {
  readonly autenticacion = inject(AutenticacionService);

  readonly iconoGrupo = iconoGrupo;
  readonly iconoAbrir = ArrowUpRight;
  readonly iconoNota = Info;

  readonly opciones = computed(() => {
    return MENU_PRINCIPAL.filter(opcion => {
      return !opcion.permiso || this.autenticacion.tienePermiso(opcion.permiso);
    });
  });

  moduloDisponible(ruta: string): boolean {
    return ['perfil', 'clientes', 'tipos-habitacion', 'usuarios', 'roles'].includes(ruta);
  }
}
