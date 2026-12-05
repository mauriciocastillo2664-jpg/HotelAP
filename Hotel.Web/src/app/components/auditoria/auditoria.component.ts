import { DatePipe } from '@angular/common';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { EMPTY, catchError, expand, finalize, of, reduce } from 'rxjs';
import { IAuditoria, NOMBRES_RESULTADO, fechaUtc, nombreAccion, nombreEntidad } from '../../modelo/administracion';
import { fechaIso } from '../../modelo/reservacion';
import { IUsuario } from '../../modelo/usuario';
import { AdministracionService } from '../../services/administracion.service';
import { AutenticacionService } from '../../services/autenticacion.service';
import { mensajeErrorApi } from '../../services/respuesta-api';
import { UsuarioService } from '../../services/usuario.service';

const FILAS_POR_PAGINA = 25;
const TAMANO_USUARIOS = 100;

export type FiltroResultado = 'todos' | 'Exito' | 'Fallido' | 'Denegado';

/** Registro listo para mostrar: fecha local, textos legibles y nombre del usuario. */
export interface IRegistroAuditoria extends IAuditoria {
  fecha: Date;
  dia: string;
  accionTexto: string;
  entidadTexto: string;
}

@Component({
  selector: 'app-auditoria',
  standalone: true,
  imports: [ReactiveFormsModule, DatePipe, RouterLink],
  templateUrl: './auditoria.component.html',
  styleUrls: ['../compartido/pantalla.css', './auditoria.component.css']
})
export class AuditoriaComponent implements OnInit {
  private readonly servicio = inject(AdministracionService);
  private readonly usuarios = inject(UsuarioService);
  private readonly autenticacion = inject(AutenticacionService);
  private readonly constructorFormulario = inject(FormBuilder);
  private readonly destruir = inject(DestroyRef);

  readonly resultados: readonly { id: FiltroResultado; nombre: string }[] = [
    { id: 'todos', nombre: 'Todos' },
    { id: 'Exito', nombre: 'Éxito' },
    { id: 'Fallido', nombre: 'Fallidos' },
    { id: 'Denegado', nombre: 'Denegados' }
  ];

  readonly filtros = this.constructorFormulario.nonNullable.group({
    texto: '',
    entidad: '',
    usuarioId: '',
    desde: '',
    hasta: ''
  });

  registros: IRegistroAuditoria[] = [];
  nombresUsuario = new Map<number, string>();
  resultado: FiltroResultado = 'todos';
  pagina = 1;

  cargando = false;
  errorLista = '';
  consultadoEn: Date | null = null;

  get entidades(): { id: string; nombre: string }[] {
    return [...new Set(this.registros.map(registro => registro.entidad))]
      .map(id => ({ id, nombre: nombreEntidad(id) }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre));
  }

  get usuariosConRegistros(): { id: number; nombre: string }[] {
    return [...new Set(this.registros.map(registro => registro.usuarioId).filter((id): id is number => id !== null))]
      .map(id => ({ id, nombre: this.nombreUsuario(id) }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre));
  }

  /** Registros que cumplen todos los filtros menos el de resultado (para los contadores). */
  private get sinFiltroResultado(): IRegistroAuditoria[] {
    const { texto, entidad, usuarioId, desde, hasta } = this.filtros.getRawValue();
    const busqueda = this.normalizar(texto.trim());
    return this.registros.filter(registro =>
      (!entidad || registro.entidad === entidad)
      && (!usuarioId || String(registro.usuarioId ?? '') === usuarioId)
      && (!desde || registro.dia >= desde)
      && (!hasta || registro.dia <= hasta)
      && (!busqueda || this.normalizar(`${registro.accionTexto} ${registro.accion} ${registro.entidadTexto} ${registro.entidadId ?? ''} ${this.nombreUsuario(registro.usuarioId)}`).includes(busqueda)));
  }

  get filtrados(): IRegistroAuditoria[] {
    const registros = this.sinFiltroResultado;
    return this.resultado === 'todos' ? registros : registros.filter(registro => registro.resultado === this.resultado);
  }

  get totalPaginas(): number {
    return Math.max(1, Math.ceil(this.filtrados.length / FILAS_POR_PAGINA));
  }

  get registrosPagina(): IRegistroAuditoria[] {
    const inicio = (this.pagina - 1) * FILAS_POR_PAGINA;
    return this.filtrados.slice(inicio, inicio + FILAS_POR_PAGINA);
  }

  get hayFiltros(): boolean {
    return Object.values(this.filtros.getRawValue()).some(valor => valor !== '') || this.resultado !== 'todos';
  }

  ngOnInit(): void {
    this.cargar();
    this.cargarUsuarios();
  }

  cargar(): void {
    if (this.cargando) {
      return;
    }
    this.cargando = true;
    this.errorLista = '';
    this.servicio.listarAuditoria().pipe(
      takeUntilDestroyed(this.destruir),
      finalize(() => this.cargando = false)
    ).subscribe({
      next: registros => {
        this.registros = registros.map(registro => this.preparar(registro)).sort((a, b) => b.id - a.id);
        this.consultadoEn = new Date();
        this.pagina = Math.min(this.pagina, this.totalPaginas);
      },
      error: error => this.errorLista = mensajeErrorApi(error, 'No se pudo consultar la auditoría.')
    });
  }

  contar(filtro: FiltroResultado): number {
    const registros = this.sinFiltroResultado;
    return filtro === 'todos' ? registros.length : registros.filter(registro => registro.resultado === filtro).length;
  }

  filtrarResultado(filtro: FiltroResultado): void {
    this.resultado = filtro;
    this.pagina = 1;
  }

  aplicarFiltros(): void {
    this.pagina = 1;
  }

  limpiarFiltros(): void {
    this.filtros.reset({ texto: '', entidad: '', usuarioId: '', desde: '', hasta: '' });
    this.resultado = 'todos';
    this.pagina = 1;
  }

  irAPagina(pagina: number): void {
    this.pagina = Math.min(Math.max(1, pagina), this.totalPaginas);
  }

  nombreUsuario(id: number | null): string {
    if (id === null) {
      return 'Sistema';
    }
    return this.nombresUsuario.get(id) ?? `Usuario #${id}`;
  }

  nombreResultado(resultado: string): string {
    return NOMBRES_RESULTADO[resultado] ?? resultado;
  }

  claseResultado(resultado: string): string {
    return resultado === 'Exito' ? 'estado-confirmada' : resultado === 'Denegado' ? 'estado-cancelada' : 'estado-pendiente';
  }

  /** Enlace a la pantalla donde se puede revisar el registro afectado, si existe. */
  enlace(registro: IAuditoria): { ruta: string; texto: string } | null {
    switch (registro.entidad) {
      case 'Reservacion':
        return this.autenticacion.tienePermiso('Reservaciones.Leer') ? { ruta: '/modulos/reservaciones', texto: 'Ir a Reservaciones' } : null;
      case 'Habitacion':
        return this.autenticacion.tienePermiso('Habitaciones.Leer') ? { ruta: '/modulos/habitaciones', texto: 'Ir a Habitaciones' } : null;
      case 'Usuario':
        return this.autenticacion.tienePermiso('Usuarios.Gestionar') ? { ruta: '/modulos/usuarios', texto: 'Ir a Usuarios' } : null;
      default:
        return null;
    }
  }

  /** Los nombres solo se pueden consultar con permiso de usuarios; sin él se muestra el número. */
  private cargarUsuarios(): void {
    if (!this.autenticacion.tienePermiso('Usuarios.Gestionar')) {
      return;
    }
    const pedir = (pagina: number) => this.usuarios.listar(pagina, TAMANO_USUARIOS);
    let pagina = 1;
    pedir(pagina).pipe(
      expand(lote => lote.length === TAMANO_USUARIOS && pagina < 20 ? pedir(++pagina) : EMPTY),
      reduce((todos, lote) => todos.concat(lote), [] as IUsuario[]),
      catchError(() => of([] as IUsuario[])),
      takeUntilDestroyed(this.destruir)
    ).subscribe(usuarios => {
      this.nombresUsuario = new Map(usuarios.map(usuario => [usuario.id, `${usuario.nombres} ${usuario.apellidos} (${usuario.nombreUsuario})`]));
    });
  }

  private preparar(registro: IAuditoria): IRegistroAuditoria {
    const fecha = fechaUtc(registro.fechaUtc);
    return {
      ...registro,
      fecha,
      dia: fechaIso(fecha),
      accionTexto: nombreAccion(registro.accion, registro.resultado),
      entidadTexto: nombreEntidad(registro.entidad)
    };
  }

  private normalizar(texto: string): string {
    return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  }
}
