import { DatePipe } from '@angular/common';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Observable, catchError, finalize, forkJoin, map, of, switchMap } from 'rxjs';
import { ICliente } from '../../modelo/cliente';
import { IFactura, IFacturaDetalle } from '../../modelo/finanzas';
import { IReservacion } from '../../modelo/reservacion';
import { ColonesPipe } from '../../pipes/colones.pipe';
import { AutenticacionService } from '../../services/autenticacion.service';
import { ClienteService } from '../../services/cliente.service';
import { FinanzasService } from '../../services/finanzas.service';
import { ReservacionService } from '../../services/reservacion.service';
import { mensajeErrorApi } from '../../services/respuesta-api';

const NOMBRES_CONCEPTO: Record<string, string> = {
  Hospedaje: 'Hospedaje', CargoAdicional: 'Cargo adicional', Restaurante: 'Restaurante', Recargo: 'Recargo', Ajuste: 'Ajuste',
  Descuento: 'Descuento'
};

@Component({
  selector: 'app-facturas',
  standalone: true,
  imports: [ReactiveFormsModule, DatePipe, ColonesPipe],
  templateUrl: './facturas.component.html',
  styleUrls: ['../compartido/pantalla.css', './facturas.component.css']
})
export class FacturasComponent implements OnInit {
  private readonly finanzas = inject(FinanzasService);
  private readonly reservacionesServicio = inject(ReservacionService);
  private readonly clientesServicio = inject(ClienteService);
  private readonly autenticacion = inject(AutenticacionService);
  private readonly constructorFormulario = inject(FormBuilder);
  private readonly destruir = inject(DestroyRef);

  readonly tamanoPagina = 15;
  readonly puedeVerClientes = this.autenticacion.tienePermiso('Clientes.Leer');
  readonly filtro = this.constructorFormulario.nonNullable.control('');

  facturas: IFactura[] = [];
  reservaciones = new Map<number, IReservacion>();
  clientes = new Map<number, ICliente | null>();
  pagina = 1;

  seleccionada: IFactura | null = null;
  detalles: IFacturaDetalle[] = [];

  cargando = false;
  cargandoDetalle = false;
  enviando = false;
  errorLista = '';
  error = '';
  mensajeEnvio = '';

  get filtradas(): IFactura[] {
    const texto = this.filtro.value.trim().toLowerCase();
    return this.facturas.filter(factura => !texto
      || factura.numeroFactura.toLowerCase().includes(texto)
      || this.nombreCliente(factura.clienteId).toLowerCase().includes(texto)
      || this.origen(factura).toLowerCase().includes(texto));
  }

  get totalPaginas(): number {
    return Math.max(1, Math.ceil(this.filtradas.length / this.tamanoPagina));
  }

  get visibles(): IFactura[] {
    const pagina = Math.min(this.pagina, this.totalPaginas);
    return this.filtradas.slice((pagina - 1) * this.tamanoPagina, pagina * this.tamanoPagina);
  }

  get totalFacturado(): number {
    return this.filtradas.reduce((suma, factura) => suma + factura.total, 0);
  }

  ngOnInit(): void {
    this.filtro.valueChanges.pipe(takeUntilDestroyed(this.destruir)).subscribe(() => this.pagina = 1);
    this.cargar();
  }

  // la api solo lista facturas por cliente
  cargar(): void {
    if (this.cargando) {
      return;
    }
    this.cargando = true;
    this.errorLista = '';
    this.reservacionesServicio.listarTodas().pipe(
      switchMap(reservaciones => {
        this.reservaciones = new Map(reservaciones.map(reservacion => [reservacion.id, reservacion]));
        const clientes = [...new Set(reservaciones.map(reservacion => reservacion.clienteId))];
        if (!clientes.length) {
          return of<IFactura[]>([]);
        }
        return forkJoin(clientes.map(id => this.finanzas.listarFacturasCliente(id))).pipe(
          map(listas => listas.flat()),
          switchMap(facturas => this.cargarClientes(facturas.map(factura => factura.clienteId)).pipe(map(() => facturas)))
        );
      }),
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargando = false)
    ).subscribe({
      next: facturas => {
        const unicas = new Map(facturas.map(factura => [factura.id, factura]));
        this.facturas = [...unicas.values()].sort((a, b) => b.fechaEmision.localeCompare(a.fechaEmision) || b.id - a.id);
        this.pagina = 1;
      },
      error: error => this.errorLista = mensajeErrorApi(error, 'No se pudieron consultar las facturas.')
    });
  }

  seleccionar(factura: IFactura): void {
    if (this.cargandoDetalle) {
      return;
    }
    this.error = '';
    this.mensajeEnvio = '';
    this.seleccionada = factura;
    this.detalles = [];
    this.cargandoDetalle = true;
    this.finanzas.listarDetallesFactura(factura.id).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargandoDetalle = false)
    ).subscribe({
      next: detalles => {
        this.detalles = detalles;
        setTimeout(() => document.getElementById('factura-titulo')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      },
      error: error => this.error = mensajeErrorApi(error, 'No se pudo consultar el detalle de la factura.')
    });
  }

  cerrar(): void {
    this.seleccionada = null;
    this.detalles = [];
    this.error = '';
    this.mensajeEnvio = '';
  }

  enviarCorreo(factura: IFactura): void {
    if (this.enviando) {
      return;
    }
    this.error = '';
    this.mensajeEnvio = '';
    this.enviando = true;
    this.finanzas.enviarFactura(factura.id).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.enviando = false)
    ).subscribe({
      next: () => {
        const correo = this.clientes.get(factura.clienteId)?.email;
        this.mensajeEnvio = correo
          ? `La factura ${factura.numeroFactura} se envió a ${correo}.`
          : `La factura ${factura.numeroFactura} se envió al correo del cliente.`;
      },
      error: error => this.error = mensajeErrorApi(error, 'No se pudo enviar la factura por correo.')
    });
  }

  imprimir(): void {
    window.print();
  }

  nombreCliente(id: number): string {
    const cliente = this.clientes.get(id);
    if (cliente) {
      return `${cliente.nombres} ${cliente.apellidos}`;
    }
    // sin permiso para leer clientes se usa el nombre que manda la api
    return [this.seleccionada, ...this.facturas].find(registro => registro?.clienteId === id && registro?.clienteNombre)?.clienteNombre
      ?? `Cliente #${id}`;
  }

  identificacionCliente(id: number): string {
    return this.clientes.get(id)?.numeroIdentificacion ?? '';
  }

  origen(factura: IFactura): string {
    if (factura.reservacionId) {
      return this.reservaciones.get(factura.reservacionId)?.codigo ?? `Reservación #${factura.reservacionId}`;
    }
    return factura.pedidoId ? `Pedido #${factura.pedidoId}` : '—';
  }

  nombreConcepto(tipo: string): string {
    return NOMBRES_CONCEPTO[tipo] ?? tipo;
  }

  private cargarClientes(ids: number[]): Observable<void> {
    const pendientes = [...new Set(ids)].filter(id => !this.clientes.has(id));
    if (!this.puedeVerClientes || pendientes.length === 0) {
      return of(undefined);
    }
    return forkJoin(pendientes.map(id => this.clientesServicio.obtener(id).pipe(catchError(() => of(null))))).pipe(
      map(clientes => {
        pendientes.forEach((id, indice) => this.clientes.set(id, clientes[indice]));
      })
    );
  }
}
