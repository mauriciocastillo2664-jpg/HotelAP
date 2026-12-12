import { AvisosComponent } from '../components/avisos/avisos.component';
import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { IonContent, IonHeader, IonToolbar, IonTitle, IonFooter } from '@ionic/angular/standalone';
import { AutenticacionService } from '../services/autenticacion.service';

@Component({
  selector: 'app-huesped-layout',
  standalone: true,
  host: { class: 'ion-page' },
  imports: [AvisosComponent, RouterOutlet, RouterLink, RouterLinkActive, IonContent, IonHeader, IonToolbar, IonTitle, IonFooter],
  templateUrl: './huesped-layout.component.html'
})
export class HuespedLayoutComponent {
  readonly autenticacion = inject(AutenticacionService);
  saliendo = false;

  salir(): void {
    if (this.saliendo) {
      return;
    }
    this.saliendo = true;
    this.autenticacion.cerrarSesion().subscribe({
      next: () => this.saliendo = false,
      error: () => this.saliendo = false
    });
  }
}
