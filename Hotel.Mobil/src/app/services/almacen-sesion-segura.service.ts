import { Injectable, InjectionToken, inject } from '@angular/core';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { environment } from '../../environments/environment';
import { ISesionGuardada } from '../models/sesion-guardada';

interface IPluginSesionSegura {
  leer(): Promise<{ valor: string | null }>;
  guardar(datos: { valor: string }): Promise<void>;
  eliminar(): Promise<void>;
}

export interface IPuenteSesionSegura extends IPluginSesionSegura {
  disponible: boolean;
}

const plugin = registerPlugin<IPluginSesionSegura>('SesionSegura');

export const PUENTE_SESION_SEGURA = new InjectionToken<IPuenteSesionSegura>(
  'PuenteSesionSegura',
  {
    providedIn: 'root',
    factory: () => ({
      disponible:
        Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android',
      leer: () => plugin.leer(),
      guardar: (datos) => plugin.guardar(datos),
      eliminar: () => plugin.eliminar()
    })
  }
);

@Injectable({ providedIn: 'root' })
export class AlmacenSesionSeguraService {
  private readonly puente = inject(PUENTE_SESION_SEGURA);
  private pendiente: Promise<unknown> = Promise.resolve();
  readonly disponible = this.puente.disponible;

  leer(): Promise<ISesionGuardada | null> {
    return this.encolar(async () => {
      if (!this.disponible) {
        return null;
      }
      const resultado = await this.puente.leer();
      if (resultado.valor === null) {
        return null;
      }
      let datos: ISesionGuardada;
      try {
        datos = JSON.parse(resultado.valor);
      } catch {
        await this.puente.eliminar();
        return null;
      }
      if (!this.valida(datos) || datos.api !== this.apiActual()) {
        // Un cambio de servidor nunca debe enviarle las credenciales guardadas del anterior.
        await this.puente.eliminar();
        return null;
      }
      return datos;
    });
  }

  guardar(refreshToken: string, refreshTokenExpiraUtc: string): Promise<void> {
    return this.encolar(async () => {
      if (!this.disponible) {
        return;
      }
      const datos: ISesionGuardada = {
        version: 1,
        api: this.apiActual(),
        refreshToken,
        refreshTokenExpiraUtc
      };
      if (!this.valida(datos)) {
        throw new Error('La sesión no se puede guardar de forma segura.');
      }
      await this.puente.guardar({ valor: JSON.stringify(datos) });
    });
  }

  eliminar(): Promise<void> {
    return this.encolar(async () => {
      if (this.disponible) {
        await this.puente.eliminar();
      }
    });
  }

  private encolar<T>(operacion: () => Promise<T>): Promise<T> {
    // Un borrado solicitado durante una escritura siempre se ejecuta después de ella.
    const resultado = this.pendiente.then(operacion);
    this.pendiente = resultado.catch(() => undefined);
    return resultado;
  }

  private apiActual(): string {
    return environment.apiUrl.replace(/\/$/, '');
  }

  private valida(datos: ISesionGuardada | null): datos is ISesionGuardada {
    return (
      datos !== null &&
      typeof datos === 'object' &&
      datos.version === 1 &&
      typeof datos.api === 'string' &&
      datos.api.startsWith('https://') &&
      typeof datos.refreshToken === 'string' &&
      datos.refreshToken.length >= 32 &&
      datos.refreshToken.length <= 4096 &&
      typeof datos.refreshTokenExpiraUtc === 'string' &&
      Number.isFinite(Date.parse(datos.refreshTokenExpiraUtc))
    );
  }
}
