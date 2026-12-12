import { Component, OnInit, inject } from '@angular/core';
import { Router } from '@angular/router';
import { IonContent } from '@ionic/angular/standalone';
import { firstValueFrom } from 'rxjs';
import { AutenticacionService } from '../../services/autenticacion.service';

@Component({
  standalone: true,
  host: { class: 'ion-page' },
  imports: [IonContent],
  templateUrl: './reanudar-sesion.component.html'
})
export class ReanudarSesionComponent implements OnInit {
  readonly autenticacion = inject(AutenticacionService);
  private readonly router = inject(Router);
  saliendo = false;

  ngOnInit(): void {
    if (!this.autenticacion.recuperacionPendiente()) {
      void this.router.navigateByUrl(
        this.autenticacion.autenticado() ? '/inicio' : '/login'
      );
    }
  }

  async reintentar(): Promise<void> {
    if (this.autenticacion.recuperando() || this.saliendo) {
      return;
    }
    if (await this.autenticacion.recuperarSesion()) {
      void this.router.navigateByUrl('/inicio');
    } else if (!this.autenticacion.recuperacionPendiente()) {
      void this.router.navigateByUrl('/login');
    }
  }

  async usarOtraCuenta(): Promise<void> {
    if (this.saliendo || this.autenticacion.recuperando()) {
      return;
    }
    this.saliendo = true;
    try {
      await firstValueFrom(this.autenticacion.cerrarSesion());
    } catch {
      // El borrado local se realiza antes de intentar la revocación en el servidor.
    } finally {
      this.saliendo = false;
    }
  }
}
