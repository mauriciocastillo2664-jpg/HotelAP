import { DatePipe } from '@angular/common';
import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NotificacionesService } from '../../services/notificaciones.service';
@Component({
  selector: 'app-avisos',
  standalone: true,
  imports: [DatePipe, RouterLink],
  templateUrl: './avisos.component.html',
  styleUrl: './avisos.component.css',
})
export class AvisosComponent implements OnInit, OnDestroy {
  readonly avisos = inject(NotificacionesService);
  ruta(aviso: { tipo: string }): string {
    return aviso.tipo === 'Mesa'
      ? '/modulos/mesas'
      : aviso.tipo === 'Pedido'
        ? '/modulos/pedidos'
        : '/modulos/reservaciones';
  }
  abrir(evento: Event, id: number): void {
    this.avisos.leer(id);
    (evento.target as HTMLElement).closest('details')?.removeAttribute('open');
  }
  ngOnInit(): void {
    void this.avisos.iniciar();
  }
  ngOnDestroy(): void {
    void this.avisos.detener();
  }
}
