import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, switchMap, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import { AutenticacionService } from '../services/autenticacion.service';

export const autenticacionInterceptor: HttpInterceptorFn = (solicitud, siguiente) => {
  const autenticacion = inject(AutenticacionService);
  const esApi = solicitud.url.startsWith(`${environment.apiUrl}/`);
  const esAutenticacion = solicitud.url.startsWith(`${environment.apiUrl}/Autenticacion/`);

  const esRegistro = solicitud.url === `${environment.apiUrl}/RegistroCliente`
    || solicitud.url.startsWith(`${environment.apiUrl}/RegistroCliente/`);

  const esActivacion = solicitud.url === `${environment.apiUrl}/Invitacion/Aceptar`;

  // Nunca enviar credenciales a otros servidores ni al propio flujo de renovación.
  if (!esApi || esAutenticacion || esActivacion || esRegistro || !autenticacion.autenticado()) {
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

          // Otra solicitud puede haber renovado mientras esta esperaba respuesta.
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
