import { HttpErrorResponse } from '@angular/common/http';
import { IRespuesta } from '../models/autenticacion';

export function extraerDatos<T>(respuesta: IRespuesta<T>): T {
  if (!respuesta.success || respuesta.data === null || respuesta.data === undefined) {
    throw new HttpErrorResponse({
      status: respuesta.estadoHttp || 400,
      error: { error: respuesta.error || 'No se pudo completar la operación.' }
    });
  }
  return respuesta.data;
}

export function mensajeErrorApi(error: unknown, alternativa: string): string {
  if (!(error instanceof HttpErrorResponse)) {
    return alternativa;
  }
  if (error.status === 0) {
    return 'No se pudo conectar con el servidor. Revisá la conexión y volvé a intentar.';
  }
  if (error.status === 401) {
    return 'Tu sesión terminó. Volvé a iniciar sesión.';
  }
  if (error.status === 403) {
    return 'Tu cuenta no tiene permiso para realizar esta operación.';
  }
  if (error.status === 429) {
    return 'Se realizaron demasiadas solicitudes. Esperá un momento antes de volver a intentar.';
  }
  const cuerpo = error.error;
  if (typeof cuerpo?.error === 'string' && cuerpo.error.length > 0) {
    return cuerpo.error;
  }
  if (cuerpo?.errors && typeof cuerpo.errors === 'object') {
    const mensajes = Object.values(cuerpo.errors).flat().filter(mensaje => typeof mensaje === 'string');
    if (mensajes.length > 0) {
      return mensajes.join(' ');
    }
  }
  return alternativa;
}

// Un 401 al ingresar rechaza las credenciales; no describe una sesión vencida.
export function mensajeErrorInicioSesion(error: unknown): string {
  if (error instanceof HttpErrorResponse && error.status === 401) {
    const detalle = error.error?.error;
    const mensaje = typeof detalle === 'string' && detalle.trim().length > 0
      ? detalle.trim()
      : 'No pudimos iniciar sesión. Revisá el usuario y la contraseña.';
    return `${mensaje} Si hiciste varios intentos fallidos, pedí a recepción que revise si tu cuenta está bloqueada.`;
  }

  return mensajeErrorApi(
    error,
    'No pudimos ingresar. Revisá tus datos y la conexión con el servidor.'
  );
}
