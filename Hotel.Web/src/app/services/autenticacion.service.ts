import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, catchError, finalize, map, of, shareReplay, switchMap, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import { IRespuesta, ISesionAutenticada, IUsuarioAutenticado } from '../modelo/autenticacion';

export const MENSAJE_SOLO_PERSONAL = 'Esta página es para el personal del hotel. Para ver sus reservaciones y pedidos, use la aplicación móvil.';

// los clientes usan la app; la web queda para el personal
export function esCuentaDeCliente(usuario: IUsuarioAutenticado): boolean {
  return usuario.roles.length > 0 && usuario.roles.every(rol => rol === 'Huesped');
}

@Injectable({ providedIn: 'root' })
export class AutenticacionService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly sesion = signal<ISesionAutenticada | null>(null);
  private renovacionEnCurso: Observable<ISesionAutenticada> | null = null;
  private versionSesion = 0;

  // los tokens solo viven en memoria, al recargar hay que entrar de nuevo
  readonly usuario = computed(() => this.sesion()?.usuario ?? null);
  readonly autenticado = computed(() => this.sesion() !== null);

  login(identificador: string, contrasena: string): Observable<ISesionAutenticada> {
    const version = ++this.versionSesion;
    return this.http.post<IRespuesta<ISesionAutenticada>>(
      `${environment.apiUrl}/Autenticacion/Login`,
      { identificador: identificador.trim(), contrasena }
    ).pipe(
      map(respuesta => this.extraerSesion(respuesta)),
      switchMap(sesion => esCuentaDeCliente(sesion.usuario) ? this.rechazarCliente(sesion) : of(sesion)),
      map(sesion => {
        if (version === this.versionSesion) {
          this.sesion.set(sesion);
        }
        return sesion;
      })
    );
  }

  tienePermiso(permiso: string): boolean {
    return this.usuario()?.permisos.includes(permiso) ?? false;
  }

  obtenerAccessToken(): string | null {
    return this.sesion()?.accessToken ?? null;
  }

  obtenerTokenVigente(): Observable<string> {
    const sesion = this.sesion();
    if (!sesion) {
      return throwError(() => new Error('La sesión terminó. Inicie sesión nuevamente.'));
    }

    const expira = Date.parse(sesion.accessTokenExpiraUtc);
    if (Number.isFinite(expira) && expira > Date.now() + 30000) {
      return of(sesion.accessToken);
    }

    return this.renovarSesion().pipe(map(nuevaSesion => nuevaSesion.accessToken));
  }

  renovarSesion(): Observable<ISesionAutenticada> {
    if (this.renovacionEnCurso) {
      return this.renovacionEnCurso;
    }

    const sesion = this.sesion();
    if (!sesion || Date.parse(sesion.refreshTokenExpiraUtc) <= Date.now()) {
      this.finalizarSesion();
      return throwError(() => new Error('La sesión expiró. Inicie sesión nuevamente.'));
    }

    const version = this.versionSesion;
    // una sola renovación compartida para no usar el mismo refresh token dos veces
    this.renovacionEnCurso = this.http.post<IRespuesta<ISesionAutenticada>>(
      `${environment.apiUrl}/Autenticacion/Renovar`,
      { refreshToken: sesion.refreshToken }
    ).pipe(
      map(respuesta => {
        const nuevaSesion = this.extraerSesion(respuesta);
        if (version !== this.versionSesion) {
          throw new Error('La sesión cambió durante la renovación.');
        }
        this.sesion.set(nuevaSesion);
        return nuevaSesion;
      }),
      catchError(error => {
        if (version === this.versionSesion) {
          this.finalizarSesion();
        }
        return throwError(() => error);
      }),
      finalize(() => {
        this.renovacionEnCurso = null;
      }),
      shareReplay({ bufferSize: 1, refCount: false })
    );

    return this.renovacionEnCurso;
  }

  cerrarSesion(): Observable<void> {
    // se espera la renovación pendiente para revocar el token más nuevo
    const sesionActual = this.renovacionEnCurso ?? of(this.sesion());
    return sesionActual.pipe(
      catchError(() => of(null)),
      switchMap(sesion => {
        if (!sesion) {
          return of(undefined);
        }
        return this.http.post<IRespuesta<unknown>>(
          `${environment.apiUrl}/Autenticacion/Logout`,
          { refreshToken: sesion.refreshToken }
        ).pipe(map(() => undefined));
      }),
      finalize(() => this.finalizarSesion())
    );
  }

  finalizarSesion(navegar = true): void {
    this.versionSesion++;
    this.sesion.set(null);
    if (navegar) {
      void this.router.navigateByUrl('/login');
    }
  }

  // se revoca el refresh token recién emitido para no dejar la sesión abierta en el servidor
  private rechazarCliente(sesion: ISesionAutenticada): Observable<never> {
    const rechazo = new HttpErrorResponse({ status: 403, error: { error: MENSAJE_SOLO_PERSONAL } });
    return this.http.post<IRespuesta<unknown>>(
      `${environment.apiUrl}/Autenticacion/Logout`,
      { refreshToken: sesion.refreshToken }
    ).pipe(
      catchError(() => of(null)),
      switchMap(() => throwError(() => rechazo))
    );
  }

  private extraerSesion(respuesta: IRespuesta<ISesionAutenticada>): ISesionAutenticada {
    if (!respuesta.success || !respuesta.data) {
      throw new HttpErrorResponse({
        status: respuesta.estadoHttp || 401,
        error: { error: respuesta.error || 'No se pudo iniciar la sesión.' }
      });
    }
    return respuesta.data;
  }
}
