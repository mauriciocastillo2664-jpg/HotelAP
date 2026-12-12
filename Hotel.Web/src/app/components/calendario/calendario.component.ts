import { HttpClient } from '@angular/common/http';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { environment } from '../../../environments/environment';
import { IRespuesta } from '../../modelo/autenticacion';
import { extraerDatos, mensajeErrorApi } from '../../services/respuesta-api';
interface IHabitacionCalendario {
  id: number;
  numero: string;
  tipo: string;
  bloqueada: boolean;
}
interface IEventoCalendario {
  reservacionId: number;
  habitacionId: number;
  codigo: string;
  entrada: string;
  salida: string;
  estado: string;
}
interface ICalendario {
  totalHabitaciones: number;
  habitaciones: IHabitacionCalendario[];
  eventos: IEventoCalendario[];
}
@Component({
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './calendario.component.html',
  styleUrl: './calendario.component.css',
})
export class CalendarioComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly destruir = inject(DestroyRef);
  inicio = new Date(Date.now() - 6 * 3600000).toISOString().slice(0, 10);
  cantidadDias = 14;
  tipoId: number | null = null;
  pagina = 1;
  cargando = false;
  error = '';
  dias: string[] = [];
  resultado: ICalendario | null = null;
  tipos: { id: number; nombre: string }[] = [];
  ngOnInit(): void {
    this.http
      .get<IRespuesta<{ tipos: { id: number; nombre: string }[] }>>(
        `${environment.apiUrl}/CatalogoHabitaciones/filtros`,
      )
      .pipe(takeUntilDestroyed(this.destruir))
      .subscribe({
        next: (r) => (this.tipos = extraerDatos(r).tipos),
        error: () =>
          (this.error =
            'No se pudieron cargar los tipos. Podés consultar todas las habitaciones.'),
      });
    this.cargar();
  }
  cargar(): void {
    if (this.cargando) return;
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(this.inicio) ||
      !Number.isInteger(this.cantidadDias) ||
      this.cantidadDias < 1 ||
      this.cantidadDias > 31
    ) {
      this.error = 'Elegí una fecha y de 1 a 31 días.';
      return;
    }
    const fechas = Array.from({ length: this.cantidadDias }, (_, i) =>
      this.sumar(this.inicio, i),
    );
    const fin = this.sumar(this.inicio, this.cantidadDias);
    const params: Record<string, string | number> = {
      inicio: this.inicio,
      fin,
      pagina: this.pagina,
    };
    if (this.tipoId) params['tipoId'] = this.tipoId;
    this.cargando = true;
    this.error = '';
    this.http
      .get<IRespuesta<ICalendario>>(`${environment.apiUrl}/Calendario`, {
        params,
      })
      .pipe(
        takeUntilDestroyed(this.destruir),
        finalize(() => (this.cargando = false)),
      )
      .subscribe({
        next: (r) => {
          this.resultado = extraerDatos(r);
          this.dias = fechas;
        },
        error: (e) =>
          (this.error = mensajeErrorApi(
            e,
            'No se pudo consultar el calendario.',
          )),
      });
  }
  evento(habitacionId: number, dia: string): IEventoCalendario | undefined {
    return this.resultado?.eventos.find(
      (e) =>
        e.habitacionId === habitacionId && e.entrada <= dia && dia < e.salida,
    );
  }
  mover(direccion: number): void {
    this.inicio = this.sumar(this.inicio, direccion * this.cantidadDias);
    this.cargar();
  }
  paginaNueva(direccion: number): void {
    this.pagina += direccion;
    this.cargar();
  }
  private sumar(fecha: string, dias: number): string {
    const fechaUtc = new Date(fecha + 'T12:00:00Z');
    fechaUtc.setUTCDate(fechaUtc.getUTCDate() + dias);
    return fechaUtc.toISOString().slice(0, 10);
  }
}
