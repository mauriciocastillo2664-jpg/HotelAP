import { DatePipe } from '@angular/common';
import {
  Component,
  DestroyRef,
  OnInit,
  effect,
  inject,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { finalize, interval } from 'rxjs';
import { IDashboardHotel } from '../../modelo/reportes-periodo';
import { ColonesPipe } from '../../pipes/colones.pipe';
import { NotificacionesService } from '../../services/notificaciones.service';
import { ReportesPeriodoService } from '../../services/reportes-periodo.service';
import { mensajeErrorApi } from '../../services/respuesta-api';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [DatePipe, RouterLink, ColonesPipe],
  templateUrl: './dashboard.component.html',
  styleUrls: ['../compartido/pantalla.css', './dashboard.component.css'],
})
export class DashboardComponent implements OnInit {
  private readonly servicio = inject(ReportesPeriodoService);
  private readonly notificaciones = inject(NotificacionesService);
  private readonly destruir = inject(DestroyRef);
  datos: IDashboardHotel | null = null;
  cargando = false;
  error = '';

  constructor() {
    effect(() => {
      const cambio = this.notificaciones.cambio();
      if (cambio > 0) {
        untracked(() => this.cargar());
      }
    });
  }

  ngOnInit(): void {
    this.cargar();
    // Las alertas por hora también cambian aunque no se modifique ninguna entidad.
    interval(60000)
      .pipe(takeUntilDestroyed(this.destruir))
      .subscribe(() => this.cargar());
  }

  cargar(): void {
    if (this.cargando) {
      return;
    }
    this.cargando = true;
    this.error = '';
    this.servicio
      .dashboard()
      .pipe(
        takeUntilDestroyed(this.destruir),
        finalize(() => (this.cargando = false)),
      )
      .subscribe({
        next: (datos) => (this.datos = datos),
        error: (error) =>
          (this.error = mensajeErrorApi(
            error,
            'No se pudo actualizar el panel. Puede volver a intentarlo.',
          )),
      });
  }
}
