import { HttpErrorResponse } from '@angular/common/http';
import { IRespuesta } from '../modelo/autenticacion';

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
    return 'No se pudo conectar con el servidor. Revise la conexión y vuelva a intentar.';
  }
  if (error.status === 401) {
    return 'Su sesión terminó. Vuelva a iniciar sesión.';
  }
  if (error.status === 403) {
    return 'Su cuenta no tiene permiso para realizar esta operación.';
  }
  if (error.status === 429) {
    return 'Se realizaron demasiadas solicitudes. Espere un momento antes de volver a intentar.';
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
