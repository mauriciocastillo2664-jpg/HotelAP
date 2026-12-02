import { Component, computed, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { finalize } from 'rxjs';
import { MENU_PRINCIPAL } from '../../modelo/menu';
import { AutenticacionService } from '../../services/autenticacion.service';

@Component({
  selector: 'app-main-layout',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  templateUrl: './main-layout.component.html',
  styleUrl: './main-layout.component.css'
})
export class MainLayoutComponent {
  readonly autenticacion = inject(AutenticacionService);
  private readonly router = inject(Router);

  readonly opciones = computed(() => {
    return MENU_PRINCIPAL.filter(opcion => {
      return !opcion.permiso || this.autenticacion.tienePermiso(opcion.permiso);
    });
  });

  readonly grupos = computed(() => {
    return [...new Set(this.opciones().map(opcion => opcion.grupo))];
  });

  menuAbierto = false;
  cerrandoSesion = false;

  cerrarMenu(): void {
    this.menuAbierto = false;
  }

  cerrarSesion(): void {
    if (this.cerrandoSesion) {
      return;
    }

    this.cerrandoSesion = true;

    this.autenticacion.cerrarSesion()
      .pipe(finalize(() => this.cerrandoSesion = false))
      .subscribe({
        next: () => void this.router.navigateByUrl('/login'),
        error: () => void this.router.navigateByUrl('/login')
      });
  }
}
