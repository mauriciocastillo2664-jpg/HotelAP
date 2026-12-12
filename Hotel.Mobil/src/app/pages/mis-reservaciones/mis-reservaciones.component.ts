import { HttpErrorResponse } from '@angular/common/http';
import { IPagoSimulado } from '../../models/pago-simulado';
import { PagoSimuladoService } from '../../services/pago-simulado.service';
import { ConectividadService } from '../../services/conectividad.service';
import { DatePipe } from '@angular/common';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Observable, catchError, finalize, forkJoin, map, of, switchMap } from 'rxjs';
import { ABONO_CONFIRMADO, ESTADO_PAGO, IAbono, IFactura, IFacturaDetalle, IPago, nombreMetodoPago } from '../../models/finanzas';
import { HORA_CHECK_IN, HORA_CHECK_OUT } from '../../models/estadia';
import { IHabitacion } from '../../models/habitacion';
import {
  GRUPOS_RESERVACION, GrupoReservacion, claseEstadoReservacion, fechaLocal, grupoReservacion, nombreEstadoReservacionId,
  ordenarReservaciones, textoHuespedes
} from '../../models/huesped';
import {
  ESTADOS_EDITABLES, ESTADO_RESERVACION, IConsultaDisponibilidad, IHabitacionDisponible, IHistorialReservacion, IReservacion,
  contarNoches, fechaIso, sumarDias
} from '../../models/reservacion';
import { ColonesPipe } from '../../pipes/colones.pipe';
import { AutenticacionService } from '../../services/autenticacion.service';
import { CatalogoHabitacionesService } from '../../services/catalogo-habitaciones.service';
import { FinanzasService } from '../../services/finanzas.service';
import { HabitacionService } from '../../services/habitacion.service';
import { ReservacionService } from '../../services/reservacion.service';
import { mensajeErrorApi } from '../../services/respuesta-api';

/** Parámetro MaxNochesPorReserva de la base de datos (el huésped no puede consultar los parámetros). */
export const MAX_NOCHES_HUESPED = 30;

function enteroValido(control: AbstractControl<number | null>): ValidationErrors | null {
  return control.value === null || Number.isInteger(control.value) ? null : { entero: true };
}

function fechasValidas(grupo: AbstractControl): ValidationErrors | null {
  const inicio: string = grupo.get('fechaInicio')?.value ?? '';
  const fin: string = grupo.get('fechaFin')?.value ?? '';
  if (!inicio || !fin) {
    return null;
  }
  if (fin <= inicio) {
    return { fechasInvertidas: true };
  }
  return contarNoches(inicio, fin) > MAX_NOCHES_HUESPED ? { demasiadasNoches: true } : null;
}

/** Datos de la reservación abierta: habitación, cuenta, abonos, factura e historial. */
interface IDetalleReservacion {
  habitacion: IHabitacion | null;
  pago: IPago | null;
  abonos: IAbono[];
  historial: IHistorialReservacion[];
}

@Component({
  selector: 'app-mis-reservaciones',
  standalone: true,
  imports: [ReactiveFormsModule, DatePipe, ColonesPipe],
  templateUrl: './mis-reservaciones.component.html',
  styleUrls: ['../compartido/pantalla.css', './mis-reservaciones.component.css']
})
export class MisReservacionesComponent implements OnInit {
  private readonly servicio = inject(ReservacionService);
  private readonly catalogo = inject(CatalogoHabitacionesService);
  private readonly finanzas = inject(FinanzasService);
  private readonly pagosSimulados = inject(PagoSimuladoService);
  readonly conectividad = inject(ConectividadService);
  simulacionHabilitada = false;
  solicitudPago: IPagoSimulado | null = null;
  errorPago = '';
  private readonly habitaciones = inject(HabitacionService);
  private readonly autenticacion = inject(AutenticacionService);
  private readonly ruta = inject(ActivatedRoute);
  private readonly fb = inject(FormBuilder);
  private readonly destruir = inject(DestroyRef);

  readonly nuevaReserva = this.ruta.snapshot.data['reservar'] === true;
  readonly grupos = GRUPOS_RESERVACION;
  readonly maxNoches = MAX_NOCHES_HUESPED;
  readonly horaEntrada = HORA_CHECK_IN;
  readonly horaSalida = HORA_CHECK_OUT;
  readonly hoy = fechaIso(new Date());
  readonly clienteId = this.autenticacion.usuario()?.clienteId ?? null;
  readonly nombreEstado = nombreEstadoReservacionId;
  readonly claseEstado = claseEstadoReservacion;
  readonly textoHuespedes = textoHuespedes;
  readonly fecha = fechaLocal;
  readonly nombreMetodo = nombreMetodoPago;

  readonly formularioBusqueda = this.fb.group({
    fechaInicio: this.fb.nonNullable.control(sumarDias(this.hoy, 1), Validators.required),
    fechaFin: this.fb.nonNullable.control(sumarDias(this.hoy, 2), Validators.required),
    cantidadAdultos: this.fb.control<number | null>(2, [Validators.required, Validators.min(1), Validators.max(20), enteroValido]),
    cantidadNinos: this.fb.control<number | null>(0, [Validators.required, Validators.min(0), Validators.max(20), enteroValido])
  }, { validators: fechasValidas });

  readonly formularioDatos = this.fb.nonNullable.group({
    codigoDescuento: ['', [Validators.maxLength(20), Validators.pattern(/^[A-Za-z0-9_-]*$/)]],
    observaciones: ['', Validators.maxLength(300)]
  });

  readonly formularioModificar = this.fb.group({
    fechaInicio: this.fb.nonNullable.control('', Validators.required),
    fechaFin: this.fb.nonNullable.control('', Validators.required),
    cantidadAdultos: this.fb.control<number | null>(1, [Validators.required, Validators.min(1), Validators.max(20), enteroValido]),
    cantidadNinos: this.fb.control<number | null>(0, [Validators.required, Validators.min(0), Validators.max(20), enteroValido])
  }, { validators: fechasValidas });

  readonly formularioCancelar = this.fb.nonNullable.group({
    motivo: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(300)]]
  });

  reservaciones: IReservacion[] = [];
  pagos = new Map<number, IPago>();
  grupo: GrupoReservacion = 'proximas';

  seleccionada: IReservacion | null = null;
  detalle: IDetalleReservacion | null = null;
  factura: IFactura | null = null;
  lineasFactura: IFacturaDetalle[] = [];
  accion: 'modificar' | 'cancelar' | null = null;

  reservando = false;
  criterios: IConsultaDisponibilidad | null = null;
  disponibles: IHabitacionDisponible[] = [];
  habitacion: IHabitacionDisponible | null = null;

  cargando = false;
  cargandoDetalle = false;
  cargandoFactura = false;
  buscando = false;
  guardando = false;
  error = '';
  errorLista = '';
  errorDisponibilidad = '';
  errorReserva = '';
  errorFactura = '';
  mensaje = '';

  get ocupado(): boolean {
    return this.guardando || this.cargandoDetalle || this.buscando;
  }

  get visibles(): IReservacion[] {
    return ordenarReservaciones(this.reservaciones.filter(r => grupoReservacion(r, this.hoy) === this.grupo), this.grupo);
  }

  get mensajeVacio(): string {
    return this.grupos.find(grupo => grupo.id === this.grupo)?.vacio ?? '';
  }

  get editable(): boolean {
    return !!this.seleccionada && ESTADOS_EDITABLES.includes(this.seleccionada.estadoReservacionId)
      && this.seleccionada.fechaFin >= this.hoy;
  }

  get abonosConfirmados(): IAbono[] {
    return (this.detalle?.abonos ?? []).filter(abono => abono.estado === ABONO_CONFIRMADO);
  }

  /** Lo que falta para cubrir el anticipo; 0 si ya se cubrió. */
  get anticipoPendiente(): number {
    const reservacion = this.seleccionada;
    if (!reservacion) {
      return 0;
    }
    const abonado = this.detalle?.pago?.totalAbonado ?? 0;
    return Math.max(0, Math.round((reservacion.anticipoRequerido - abonado) * 100) / 100);
  }

  get puedeSimularAnticipo(): boolean {
    return this.simulacionHabilitada && this.editable && this.detalle?.pago != null
      && this.seleccionada?.estadoReservacionId === ESTADO_RESERVACION.pendientePago
      && this.anticipoPendiente > 0;
  }

  abrirPagoSimulado(): void {
    if (!this.seleccionada || !this.puedeSimularAnticipo || this.ocupado) {
      return;
    }
    this.errorPago = '';
    this.solicitudPago = this.pagosSimulados.preparar(this.seleccionada.id, this.anticipoPendiente);
  }

  confirmarPagoSimulado(): void {
    const solicitud = this.solicitudPago;
    if (!solicitud || this.ocupado || !this.conectividad.enLinea()) {
      return;
    }
    this.guardando = true;
    this.errorPago = '';
    this.pagosSimulados.confirmar(solicitud).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.guardando = false)
    ).subscribe({
      next: comprobante => {
        this.pagosSimulados.finalizar(solicitud.reservacionId);
        this.solicitudPago = null;
        const mensaje = comprobante.estadoAbono === 'Confirmado'
          ? 'Anticipo simulado registrado. No se cobró dinero real. Revisá el estado y saldo actualizados.'
          : 'Este pago simulado ya fue procesado y luego reversado por recepción. Revisá los abonos.';
        this.recargar(solicitud.reservacionId, mensaje);
      },
      error: (error: HttpErrorResponse) => {
        this.errorPago = mensajeErrorApi(error, 'No pudimos confirmar el resultado. Reintentá esta misma confirmación para evitar duplicados.');
        if ([400, 403, 404, 409, 503].includes(error.status)) {
          this.pagosSimulados.finalizar(solicitud.reservacionId);
          this.solicitudPago = null;
          this.recargar(solicitud.reservacionId, 'La cuenta se actualizó. Revisá el anticipo antes de intentarlo de nuevo.');
        }
      }
    });
  }

  get nochesBusqueda(): number {
    const { fechaInicio, fechaFin } = this.formularioBusqueda.getRawValue();
    return contarNoches(fechaInicio, fechaFin);
  }

  get nochesModificar(): number {
    const { fechaInicio, fechaFin } = this.formularioModificar.getRawValue();
    return contarNoches(fechaInicio, fechaFin);
  }

  get nochesCriterios(): number {
    return this.criterios ? contarNoches(this.criterios.fechaInicio, this.criterios.fechaFin) : 0;
  }

  /** Estimación del IVA (16 %) sobre el hospedaje; el monto final lo calcula el sistema. */
  get impuestoEstimado(): number {
    return this.habitacion ? Math.round(this.habitacion.costoSinImpuestos * 0.16 * 100) / 100 : 0;
  }

  ngOnInit(): void {
    this.pagosSimulados.configuracion().pipe(takeUntilDestroyed(this.destruir)).subscribe({
      next: configuracion => this.simulacionHabilitada = configuracion.habilitado,
      error: () => this.simulacionHabilitada = false
    });
    if (this.clienteId === null) {
      return;
    }
    const reservacionId = Number(this.ruta.snapshot.queryParamMap.get('reservacion'));
    this.cargar(reservacionId > 0 ? reservacionId : null);
    if (this.nuevaReserva) {
      this.abrirReserva();
      this.prepararDesdeCatalogo();
    }
  }

  private prepararDesdeCatalogo(): void {
    const parametros = this.ruta.snapshot.queryParamMap;
    const habitacionId = Number(parametros.get('habitacion'));
    if (!Number.isInteger(habitacionId) || habitacionId <= 0) {
      return;
    }
    const fechaInicio = parametros.get('fechaInicio') || '';
    const fechaFin = parametros.get('fechaFin') || '';
    const adultos = Number(parametros.get('adultos'));
    const ninos = Number(parametros.get('ninos'));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaInicio) || !/^\d{4}-\d{2}-\d{2}$/.test(fechaFin)
        || !Number.isInteger(adultos) || !Number.isInteger(ninos)) {
      this.errorDisponibilidad = 'Revisá las fechas y huéspedes de la habitación elegida.';
      return;
    }
    this.formularioBusqueda.patchValue({ fechaInicio, fechaFin, cantidadAdultos: adultos, cantidadNinos: ninos });
    const consulta: IConsultaDisponibilidad = {
      fechaInicio, fechaFin, cantidadAdultos: adultos, cantidadNinos: ninos, tipoHabitacionId: null
    };
    this.buscando = true;
    this.catalogo.disponibilidadSeleccionada(habitacionId, consulta).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.buscando = false)
    ).subscribe({
      next: habitacion => {
        this.criterios = consulta;
        this.disponibles = habitacion ? [habitacion] : [];
        this.habitacion = habitacion;
        if (!habitacion) {
          this.errorDisponibilidad = 'La habitación elegida ya no está libre para esa visita. Buscá otra disponibilidad.';
        }
      },
      error: error => this.errorDisponibilidad = mensajeErrorApi(error, 'No pudimos verificar la habitación elegida.')
    });
  }

  cargar(abrir: number | null = null): void {
    const clienteId = this.clienteId;
    if (clienteId === null || this.cargando) {
      return;
    }
    this.cargando = true;
    this.errorLista = '';
    forkJoin({
      reservaciones: this.servicio.listarTodas(),
      pagos: this.finanzas.listarPagosCliente(clienteId).pipe(catchError(() => of<IPago[]>([])))
    }).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargando = false)
    ).subscribe({
      next: ({ reservaciones, pagos }) => {
        // La API devuelve solo las reservaciones del huésped; se filtra igual por seguridad.
        this.reservaciones = reservaciones.filter(reservacion => reservacion.clienteId === clienteId);
        this.pagos = new Map(pagos.filter(pago => pago.reservacionId !== null).map(pago => [pago.reservacionId!, pago]));
        if (abrir !== null) {
          const reservacion = this.reservaciones.find(registro => registro.id === abrir);
          if (reservacion) {
            this.grupo = grupoReservacion(reservacion, this.hoy);
            this.seleccionar(reservacion.id);
          }
        } else if (this.contarGrupo('proximas') === 0 && this.contarGrupo('curso') > 0) {
          this.grupo = 'curso';
        }
      },
      error: error => this.errorLista = mensajeErrorApi(error, 'No se pudieron consultar tus reservaciones.')
    });
  }

  elegirGrupo(grupo: GrupoReservacion): void {
    this.grupo = grupo;
  }

  contarGrupo(grupo: GrupoReservacion): number {
    return this.reservaciones.filter(reservacion => grupoReservacion(reservacion, this.hoy) === grupo).length;
  }

  noches(reservacion: IReservacion): number {
    return contarNoches(reservacion.fechaInicio, reservacion.fechaFin);
  }

  saldo(reservacion: IReservacion): number | null {
    const pago = this.pagos.get(reservacion.id);
    return pago ? pago.saldo ?? Math.max(0, pago.montoTotal - pago.totalAbonado) : null;
  }

  nombreEstadoPago(pago: IPago): string {
    return ESTADO_PAGO[pago.estadoPagoId] ?? `Estado #${pago.estadoPagoId}`;
  }

  // ---- Detalle ----

  seleccionar(id: number): void {
    if (this.ocupado) {
      return;
    }
    this.solicitudPago = null;
    this.errorPago = '';
    this.limpiarAvisos();
    this.accion = null;
    this.factura = null;
    this.lineasFactura = [];
    this.errorFactura = '';
    this.cargandoDetalle = true;
    this.servicio.obtener(id).pipe(
      switchMap(reservacion => this.cargarDetalle(reservacion).pipe(map(detalle => ({ reservacion, detalle })))),
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargandoDetalle = false)
    ).subscribe({
      next: ({ reservacion, detalle }) => {
        this.seleccionada = reservacion;
        this.detalle = detalle;
        this.actualizarFila(reservacion, detalle.pago);
        setTimeout(() => document.getElementById('detalle-titulo')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      },
      error: error => this.error = mensajeErrorApi(error, 'No se pudo consultar la reservación.')
    });
  }

  cerrarDetalle(): void {
    if (this.guardando) {
      return;
    }
    this.solicitudPago = null;
    this.errorPago = '';
    this.seleccionada = null;
    this.detalle = null;
    this.factura = null;
    this.lineasFactura = [];
    this.accion = null;
    this.limpiarAvisos();
  }

  verFactura(): void {
    const facturaId = this.detalle?.pago?.facturaId;
    if (!facturaId || this.cargandoFactura) {
      return;
    }
    this.cargandoFactura = true;
    this.errorFactura = '';
    forkJoin({
      factura: this.finanzas.obtenerFactura(facturaId),
      lineas: this.finanzas.listarDetallesFactura(facturaId)
    }).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargandoFactura = false)
    ).subscribe({
      next: ({ factura, lineas }) => {
        this.factura = factura;
        this.lineasFactura = lineas;
      },
      error: error => this.errorFactura = mensajeErrorApi(error, 'No se pudo consultar la factura.')
    });
  }

  ocultarFactura(): void {
    this.factura = null;
    this.lineasFactura = [];
  }

  nombreHistorial(registro: IHistorialReservacion): string {
    return registro.estadoAnteriorId === null ? 'Reservación creada' : this.nombreEstado(registro.estadoNuevoId);
  }

  // ---- Modificar y cancelar ----

  abrirModificar(): void {
    const reservacion = this.seleccionada;
    if (!reservacion || !this.editable || this.ocupado) {
      return;
    }
    this.limpiarAvisos();
    this.accion = 'modificar';
    this.formularioModificar.reset({
      fechaInicio: reservacion.fechaInicio,
      fechaFin: reservacion.fechaFin,
      cantidadAdultos: reservacion.cantidadAdultos,
      cantidadNinos: reservacion.cantidadNinos
    });
  }

  abrirCancelar(): void {
    if (!this.editable || this.ocupado) {
      return;
    }
    this.limpiarAvisos();
    this.accion = 'cancelar';
    this.formularioCancelar.reset();
  }

  cerrarAccion(): void {
    if (!this.guardando) {
      this.accion = null;
      this.error = '';
    }
  }

  guardarModificacion(): void {
    const reservacion = this.seleccionada;
    if (!reservacion || this.ocupado) {
      return;
    }
    this.formularioModificar.markAllAsTouched();
    this.limpiarAvisos();
    const valores = this.formularioModificar.getRawValue();
    const cambioInicio = valores.fechaInicio !== reservacion.fechaInicio;
    if (this.formularioModificar.invalid || (cambioInicio && valores.fechaInicio < this.hoy)) {
      this.error = 'Revisá las fechas y la cantidad de huéspedes antes de guardar.';
      return;
    }
    if (valores.fechaInicio === reservacion.fechaInicio && valores.fechaFin === reservacion.fechaFin
      && valores.cantidadAdultos === reservacion.cantidadAdultos && valores.cantidadNinos === reservacion.cantidadNinos) {
      this.error = 'No cambiaste ningún dato.';
      return;
    }
    this.guardando = true;
    this.servicio.modificar({
      reservacionId: reservacion.id,
      fechaInicio: valores.fechaInicio,
      fechaFin: valores.fechaFin,
      cantidadAdultos: valores.cantidadAdultos ?? 1,
      cantidadNinos: valores.cantidadNinos ?? 0
    }).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.guardando = false)
    ).subscribe({
      next: () => {
        this.accion = null;
        this.recargar(reservacion.id, `Tu reservación ${reservacion.codigo} se modificó. El total y el anticipo se recalcularon.`);
      },
      error: error => this.error = this.mensajeOperacion(error, 'No se pudo modificar la reservación.',
        'Puede que la habitación no esté libre en esas fechas, que no tenga capacidad para esa cantidad de huéspedes '
        + 'o que lo abonado supere el nuevo total.')
    });
  }

  confirmarCancelacion(): void {
    const reservacion = this.seleccionada;
    if (!reservacion || this.ocupado) {
      return;
    }
    this.formularioCancelar.markAllAsTouched();
    this.limpiarAvisos();
    if (this.formularioCancelar.invalid) {
      this.error = 'Contanos el motivo de la cancelación.';
      return;
    }
    this.guardando = true;
    this.servicio.cancelar(reservacion.id, this.formularioCancelar.controls.motivo.value.trim()).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.guardando = false)
    ).subscribe({
      next: () => {
        this.accion = null;
        this.grupo = 'canceladas';
        this.recargar(reservacion.id, `Tu reservación ${reservacion.codigo} quedó cancelada.`);
      },
      error: error => this.error = this.mensajeOperacion(error, 'No se pudo cancelar la reservación.',
        'Solo se pueden cancelar reservaciones pendientes de pago o confirmadas.')
    });
  }

  // ---- Reservar ----

  abrirReserva(): void {
    if (this.ocupado) {
      return;
    }
    this.reservando = true;
    this.cerrarDetalle();
    setTimeout(() => document.getElementById('reservar-titulo')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }

  cerrarReserva(): void {
    if (this.guardando) {
      return;
    }
    this.reservando = false;
    this.criterios = null;
    this.disponibles = [];
    this.habitacion = null;
    this.errorDisponibilidad = '';
    this.errorReserva = '';
    this.formularioDatos.reset();
  }

  /** Si la salida queda antes de la entrada, se corre un día después de la entrada. */
  ajustarSalida(): void {
    const { fechaInicio, fechaFin } = this.formularioBusqueda.getRawValue();
    if (fechaInicio && (!fechaFin || fechaFin <= fechaInicio)) {
      this.formularioBusqueda.controls.fechaFin.setValue(sumarDias(fechaInicio, 1));
    }
  }

  buscarDisponibilidad(): void {
    if (this.ocupado) {
      return;
    }
    this.formularioBusqueda.markAllAsTouched();
    this.errorDisponibilidad = '';
    this.errorReserva = '';
    const valores = this.formularioBusqueda.getRawValue();
    if (this.formularioBusqueda.invalid || valores.fechaInicio < this.hoy) {
      this.errorDisponibilidad = 'Revisá las fechas y la cantidad de huéspedes.';
      return;
    }
    const criterios: IConsultaDisponibilidad = {
      fechaInicio: valores.fechaInicio,
      fechaFin: valores.fechaFin,
      cantidadAdultos: valores.cantidadAdultos ?? 1,
      cantidadNinos: valores.cantidadNinos ?? 0,
      tipoHabitacionId: null
    };
    this.buscando = true;
    this.habitacion = null;
    this.servicio.buscarDisponibilidad(criterios).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.buscando = false)
    ).subscribe({
      next: disponibles => {
        this.disponibles = disponibles;
        this.criterios = criterios;
      },
      error: error => {
        this.disponibles = [];
        this.criterios = null;
        this.errorDisponibilidad = mensajeErrorApi(error, 'No se pudo consultar la disponibilidad.');
      }
    });
  }

  elegirHabitacion(habitacion: IHabitacionDisponible): void {
    if (!this.ocupado) {
      this.habitacion = habitacion;
      this.errorReserva = '';
      setTimeout(() => document.getElementById('confirmar-titulo')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    }
  }

  amenidades(habitacion: IHabitacionDisponible): string[] {
    return (habitacion.amenidades ?? '').split(',').map(nombre => nombre.trim()).filter(Boolean);
  }

  confirmarReserva(): void {
    const criterios = this.criterios;
    const habitacion = this.habitacion;
    const clienteId = this.clienteId;
    if (this.ocupado || !criterios || !habitacion || clienteId === null) {
      return;
    }
    this.formularioDatos.markAllAsTouched();
    this.errorReserva = '';
    if (this.formularioDatos.invalid) {
      this.errorReserva = 'Revisá el código de descuento y las observaciones.';
      return;
    }
    if (criterios.fechaInicio < this.hoy) {
      this.errorReserva = 'La fecha de entrada ya pasó. Buscá la disponibilidad de nuevo.';
      return;
    }
    const { codigoDescuento, observaciones } = this.formularioDatos.getRawValue();
    this.guardando = true;
    this.servicio.crear({
      clienteId,
      habitacionId: habitacion.id,
      fechaInicio: criterios.fechaInicio,
      fechaFin: criterios.fechaFin,
      cantidadAdultos: criterios.cantidadAdultos,
      cantidadNinos: criterios.cantidadNinos,
      codigoDescuento: codigoDescuento.trim().toUpperCase() || null,
      observaciones: observaciones.trim() || null
    }).pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.guardando = false)
    ).subscribe({
      next: reservacion => {
        this.guardando = false;
        this.cerrarReserva();
        this.reservaciones = [...this.reservaciones, reservacion];
        this.grupo = 'proximas';
        this.seleccionar(reservacion.id);
        this.mensaje = `¡Listo! Tu reservación ${reservacion.codigo} quedó registrada. `
          + 'Se confirma al cubrir el anticipo desde recepción o mediante la opción de pago simulado, cuando esté habilitada.';
      },
      error: error => this.errorReserva = this.mensajeCreacion(error)
    });
  }

  // ---- Validaciones de la plantilla ----

  campoBusquedaInvalido(nombre: 'cantidadAdultos' | 'cantidadNinos'): boolean {
    const campo = this.formularioBusqueda.controls[nombre];
    return campo.touched && campo.invalid;
  }

  get inicioBusquedaInvalido(): boolean {
    const campo = this.formularioBusqueda.controls.fechaInicio;
    return campo.touched && (campo.invalid || campo.value < this.hoy);
  }

  get finBusquedaInvalido(): boolean {
    const campo = this.formularioBusqueda.controls.fechaFin;
    return campo.touched && (campo.invalid || this.formularioBusqueda.hasError('fechasInvertidas')
      || this.formularioBusqueda.hasError('demasiadasNoches'));
  }

  campoModificarInvalido(nombre: 'cantidadAdultos' | 'cantidadNinos'): boolean {
    const campo = this.formularioModificar.controls[nombre];
    return campo.touched && campo.invalid;
  }

  get inicioModificarInvalido(): boolean {
    const campo = this.formularioModificar.controls.fechaInicio;
    const cambio = campo.value !== this.seleccionada?.fechaInicio;
    return campo.touched && (campo.invalid || (cambio && campo.value < this.hoy));
  }

  get finModificarInvalido(): boolean {
    const campo = this.formularioModificar.controls.fechaFin;
    return campo.touched && (campo.invalid || this.formularioModificar.hasError('fechasInvertidas')
      || this.formularioModificar.hasError('demasiadasNoches'));
  }

  get motivoInvalido(): boolean {
    const campo = this.formularioCancelar.controls.motivo;
    return campo.touched && campo.invalid;
  }

  get codigoInvalido(): boolean {
    const campo = this.formularioDatos.controls.codigoDescuento;
    return campo.touched && campo.invalid;
  }

  // ---- Privados ----

  private cargarDetalle(reservacion: IReservacion): Observable<IDetalleReservacion> {
    const clienteId = this.clienteId ?? reservacion.clienteId;
    return forkJoin({
      habitacion: this.servicio.listarHabitaciones(reservacion.id).pipe(
        switchMap(lista => lista.length ? this.habitaciones.obtener(lista[0].habitacionId) : of(null)),
        catchError(() => of(null))
      ),
      pago: this.finanzas.obtenerPagoReservacion(clienteId, reservacion.id).pipe(catchError(() => of(null))),
      historial: this.servicio.listarHistorial(reservacion.id).pipe(
        map(historial => [...historial].reverse()),
        catchError(() => of<IHistorialReservacion[]>([]))
      )
    }).pipe(
      switchMap(({ habitacion, pago, historial }) => (pago
        ? this.finanzas.listarAbonos(pago.id).pipe(catchError(() => of<IAbono[]>([])))
        : of<IAbono[]>([])
      ).pipe(map(abonos => ({ habitacion, pago, historial, abonos }))))
    );
  }

  /** Vuelve a consultar la reservación y su cuenta después de modificarla o cancelarla. */
  private recargar(id: number, mensaje: string): void {
    this.cargandoDetalle = true;
    this.servicio.obtener(id).pipe(
      switchMap(reservacion => this.cargarDetalle(reservacion).pipe(map(detalle => ({ reservacion, detalle })))),
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargandoDetalle = false)
    ).subscribe({
      next: ({ reservacion, detalle }) => {
        this.seleccionada = reservacion;
        this.detalle = detalle;
        this.actualizarFila(reservacion, detalle.pago);
        this.mensaje = mensaje;
      },
      error: () => {
        this.mensaje = mensaje;
        this.cargar();
      }
    });
  }

  private actualizarFila(reservacion: IReservacion, pago: IPago | null): void {
    this.reservaciones = this.reservaciones.some(fila => fila.id === reservacion.id)
      ? this.reservaciones.map(fila => fila.id === reservacion.id ? reservacion : fila)
      : [...this.reservaciones, reservacion];
    if (pago) {
      this.pagos = new Map(this.pagos).set(reservacion.id, pago);
    }
  }

  /** La API responde con un mensaje genérico ante reglas de hospedaje; se agrega una pista concreta. */
  private mensajeOperacion(error: unknown, alternativa: string, pista: string): string {
    const mensaje = mensajeErrorApi(error, alternativa);
    return mensaje.startsWith('La operación no cumple las reglas del hospedaje') ? `${alternativa} ${pista}` : mensaje;
  }

  private mensajeCreacion(error: unknown): string {
    const estado = (error as { status?: number } | null)?.status;
    const mensaje = mensajeErrorApi(error, 'No se pudo crear la reservación.');
    if (estado === 409) {
      this.criterios = null;
      this.disponibles = [];
      this.habitacion = null;
      return 'Alguien reservó esa habitación mientras completabas los datos. Buscá la disponibilidad de nuevo.';
    }
    if (mensaje.startsWith('La operación no cumple las reglas del hospedaje')) {
      return 'No se pudo crear la reservación. Revisá que el código de descuento sea válido y esté vigente.';
    }
    return mensaje;
  }

  private limpiarAvisos(): void {
    this.error = '';
    this.mensaje = '';
  }

  protected readonly ESTADO_RESERVACION = ESTADO_RESERVACION;
}
