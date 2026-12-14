import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import {
  Observable,
  TimeoutError,
  catchError,
  defer,
  finalize,
  firstValueFrom,
  from,
  map,
  of,
  shareReplay,
  switchMap,
  throwError,
  timeout
} from 'rxjs';
import { environment } from '../../environments/environment';
import { IRespuesta, ISesionAutenticada } from '../models/autenticacion';
import { ISesionGuardada } from '../models/sesion-guardada';
import { AlmacenSesionSeguraService } from './almacen-sesion-segura.service';

@Injectable({ providedIn: 'root' })
export class AutenticacionService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly almacen = inject(AlmacenSesionSeguraService);
  private readonly sesion = signal<ISesionAutenticada | null>(null);
  private guardada: ISesionGuardada | null = null;
  private renovacionEnCurso: Observable<ISesionAutenticada> | null = null;
  private versionSesion = 0;
  private inicializacion: Promise<void> | null = null;
  private versionCierre: number | null = null;

  private get cerrando(): boolean {
    return this.versionCierre === this.versionSesion;
  }

  readonly usuario = computed(() => this.sesion()?.usuario ?? null);
  readonly autenticado = computed(() => this.sesion() !== null);
  readonly recuperacionPendiente = signal(false);
  readonly recuperando = signal(false);
  readonly avisoSesion = signal('');

  inicializar(): Promise<void> {
    this.inicializacion ??= this.leerSesionGuardada();
    return this.inicializacion;
  }

  private async leerSesionGuardada(): Promise<void> {
    const version = this.versionSesion;
    try {
      const guardada = await this.almacen.leer();
      if (version !== this.versionSesion) {
        return;
      }
      if (guardada && Date.parse(guardada.refreshTokenExpiraUtc) > Date.now()) {
        this.guardada = guardada;
        this.recuperacionPendiente.set(true);
      } else if (guardada) {
        await this.almacen.eliminar();
      }
    } catch {
      this.avisoSesion.set(
        'No pudimos leer la sesión guardada. Inicie sesión nuevamente.'
      );
    }
  }

  async recuperarSesion(): Promise<boolean> {
    await this.inicializar();
    if (this.autenticado()) {
      return true;
    }
    if (!this.guardada || this.cerrando) {
      return false;
    }
    this.recuperando.set(true);
    try {
      await firstValueFrom(this.renovarSesion());
      return this.autenticado();
    } catch {
      return false;
    } finally {
      this.recuperando.set(false);
    }
  }

  login(
    identificador: string,
    contrasena: string
  ): Observable<ISesionAutenticada> {
    return defer(() => {
      const version = ++this.versionSesion;
      this.versionCierre = null;
      this.renovacionEnCurso = null;
      this.sesion.set(null);
      this.guardada = null;
      this.recuperacionPendiente.set(false);
      this.avisoSesion.set('');
      return from(this.almacen.eliminar()).pipe(
        switchMap(() =>
          this.http.post<IRespuesta<ISesionAutenticada>>(
            `${environment.apiUrl}/Autenticacion/Login`,
            { identificador: identificador.trim(), contrasena }
          )
        ),
        switchMap((respuesta) =>
          from(this.aceptarSesion(this.extraerSesion(respuesta), version))
        )
      );
    });
  }

  tienePermiso(permiso: string): boolean {
    return this.usuario()?.permisos.includes(permiso) ?? false;
  }

  obtenerAccessToken(): string | null {
    return this.sesion()?.accessToken ?? null;
  }

  obtenerTokenVigente(): Observable<string> {
    const sesion = this.sesion();
    if (!sesion || this.cerrando) {
      return throwError(
        () => new Error('La sesión terminó. Inicie sesión nuevamente.')
      );
    }
    const expira = Date.parse(sesion.accessTokenExpiraUtc);
    if (Number.isFinite(expira) && expira > Date.now() + 30000) {
      return of(sesion.accessToken);
    }
    return this.renovarSesion().pipe(
      map((nuevaSesion) => nuevaSesion.accessToken)
    );
  }

  renovarSesion(): Observable<ISesionAutenticada> {
    if (this.renovacionEnCurso) {
      return this.renovacionEnCurso;
    }
    const credencial = this.sesion() ?? this.guardada;
    if (
      !credencial ||
      this.cerrando ||
      Date.parse(credencial.refreshTokenExpiraUtc) <= Date.now()
    ) {
      this.finalizarSesion(false);
      return throwError(
        () => new Error('La sesión expiró. Inicie sesión nuevamente.')
      );
    }
    const version = this.versionSesion;
    // Tanto las solicitudes HTTP como la recuperación comparten una sola rotación.
    const renovacion = this.http
      .post<
        IRespuesta<ISesionAutenticada>
      >(`${environment.apiUrl}/Autenticacion/Renovar`, { refreshToken: credencial.refreshToken })
      .pipe(
        timeout(12000),
        switchMap((respuesta) =>
          from(this.aceptarSesion(this.extraerSesion(respuesta), version))
        ),
        catchError((error) => {
          if (version !== this.versionSesion) {
            return throwError(() => error);
          }
          if (this.esRechazoDefinitivo(error)) {
            const limpieza = this.limpiarSesionLocal();
            const versionLimpia = this.versionSesion;
            return from(limpieza).pipe(
              switchMap(() => {
                if (versionLimpia === this.versionSesion) {
                  this.avisoSesion.set(
                    'La sesión guardada venció o ya no es válida. Inicie sesión nuevamente.'
                  );
                }
                return throwError(() => error);
              })
            );
          }
          this.avisoSesion.set(
            'No pudimos renovar la sesión. Revise la conexión con el servidor y vuelva a intentar.'
          );
          return throwError(() => error);
        }),
        finalize(() => {
          if (this.renovacionEnCurso === renovacion) {
            this.renovacionEnCurso = null;
          }
        }),
        shareReplay({ bufferSize: 1, refCount: false })
      );
    this.renovacionEnCurso = renovacion;
    return renovacion;
  }

  cerrarSesion(): Observable<void> {
    return defer(() => {
      const version = this.versionSesion;
      this.versionCierre = version;
      // Si una rotación ya empezó, revoca su resultado más reciente.
      const actual =
        this.renovacionEnCurso ?? of(this.sesion() ?? this.guardada);
      return actual.pipe(
        catchError(() => of(null)),
        switchMap((credencial) => {
          if (version !== this.versionSesion) {
            return of(undefined);
          }
          return from(this.limpiarSesionLocal()).pipe(
            switchMap(() => {
              if (this.versionSesion === version + 1) {
                void this.router.navigateByUrl('/login');
              }
              if (!credencial) {
                return of(undefined);
              }
              return this.http
                .post<
                  IRespuesta<unknown>
                >(`${environment.apiUrl}/Autenticacion/Logout`, { refreshToken: credencial.refreshToken })
                .pipe(
                  timeout(12000),
                  map(() => undefined)
                );
            })
          );
        }),
        finalize(() => {
          if (this.versionCierre === version) {
            this.versionCierre = null;
          }
        })
      );
    }).pipe(shareReplay({ bufferSize: 1, refCount: false }));
  }

  finalizarSesion(navegar = true): void {
    // El estado se vacía antes de esperar el borrado del dispositivo.
    const limpieza = this.limpiarSesionLocal();
    const version = this.versionSesion;
    void limpieza.then(() => {
      if (navegar && version === this.versionSesion) {
        void this.router.navigateByUrl('/login');
      }
    });
  }

  private async limpiarSesionLocal(): Promise<void> {
    const version = ++this.versionSesion;
    this.avisoSesion.set('');
    this.sesion.set(null);
    this.guardada = null;
    this.recuperacionPendiente.set(false);
    try {
      await this.almacen.eliminar();
    } catch {
      if (version === this.versionSesion) {
        this.avisoSesion.set(
          'No pudimos borrar la sesión del dispositivo. Antes de compartirlo, vuelva a ingresar o borre los datos de la app.'
        );
      }
    }
  }

  private async aceptarSesion(
    sesion: ISesionAutenticada,
    version: number
  ): Promise<ISesionAutenticada> {
    this.validarVersion(version);
    let persistida = true;
    try {
      if (sesion.usuario.clienteId) {
        await this.almacen.guardar(
          sesion.refreshToken,
          sesion.refreshTokenExpiraUtc
        );
      } else {
        await this.almacen.eliminar();
      }
    } catch {
      this.validarVersion(version);
      // No se utiliza un almacén plano como alternativa al cifrado.
      await this.almacen.eliminar().catch(() => undefined);
      persistida = false;
    }
    this.validarVersion(version);
    this.avisoSesion.set(
      persistida
        ? ''
        : 'No pudimos guardar la sesión en este dispositivo. Tendrá que ingresar al abrir de nuevo la app.'
    );
    this.guardada = null;
    this.recuperacionPendiente.set(false);
    this.sesion.set(sesion);
    return sesion;
  }

  private validarVersion(version: number): void {
    if (version !== this.versionSesion) {
      throw new Error('La sesión cambió durante la solicitud.');
    }
  }

  private esRechazoDefinitivo(error: unknown): boolean {
    if (error instanceof TimeoutError) {
      return false;
    }
    return (
      error instanceof HttpErrorResponse &&
      [400, 401, 403].includes(error.status)
    );
  }

  private extraerSesion(
    respuesta: IRespuesta<ISesionAutenticada>
  ): ISesionAutenticada {
    const datos = respuesta.data;
    if (
      !respuesta.success ||
      !datos ||
      typeof datos.accessToken !== 'string' ||
      !datos.accessToken ||
      typeof datos.refreshToken !== 'string' ||
      datos.refreshToken.length < 32 ||
      !Number.isFinite(Date.parse(datos.accessTokenExpiraUtc)) ||
      !Number.isFinite(Date.parse(datos.refreshTokenExpiraUtc)) ||
      !datos.usuario?.id
    ) {
      throw new HttpErrorResponse({
        status: respuesta.estadoHttp >= 400 ? respuesta.estadoHttp : 401,
        error: {
          error:
            respuesta.error ||
            'La sesión no es válida. Inicie sesión nuevamente.'
        }
      });
    }
    return datos;
  }
}
