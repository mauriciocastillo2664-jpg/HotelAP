import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, switchMap, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import { AutenticacionService } from '../services/autenticacion.service';

export const autenticacionInterceptor: HttpInterceptorFn = (solicitud, siguiente) => {
  const autenticacion = inject(AutenticacionService);
  const esApi = solicitud.url.startsWith(`${environment.apiUrl}/`);
  const esAutenticacion = solicitud.url.startsWith(`${environment.apiUrl}/Autenticacion/`);

  const esActivacion = solicitud.url === `${environment.apiUrl}/Invitacion/Aceptar`;

  // no mandar el token a otros servidores ni a la renovación
  if (!esApi || esAutenticacion || esActivacion || !autenticacion.autenticado()) {
    return siguiente(solicitud);
  }

  return autenticacion.obtenerTokenVigente().pipe(
    switchMap(token => {
      const autorizada = solicitud.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
      return siguiente(autorizada).pipe(
        catchError(error => {
          if (!(error instanceof HttpErrorResponse) || error.status !== 401) {
            return throwError(() => error);
          }

          // otra solicitud pudo renovar mientras esta esperaba
          const actual = autenticacion.obtenerAccessToken();
          const renovacion = actual && actual !== token
            ? autenticacion.obtenerTokenVigente()
            : autenticacion.renovarSesion().pipe(switchMap(() => autenticacion.obtenerTokenVigente()));

          return renovacion.pipe(
            switchMap(nuevoToken => siguiente(solicitud.clone({
              setHeaders: { Authorization: `Bearer ${nuevoToken}` }
            }))),
            catchError(reintento => {
              if (reintento instanceof HttpErrorResponse && reintento.status === 401) {
                autenticacion.finalizarSesion();
              }
              return throwError(() => reintento);
            })
          );
        })
      );
    })
  );
};
