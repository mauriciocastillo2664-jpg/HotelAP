import { environment } from '../../environments/environment';
import { Injectable } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class FotosHabitacionesService {
  resolver(ruta: string | null): string | null {
    if (!ruta) {
      return null;
    }
    // el menú usa las mismas fotos incluidas en la app
    if (/^\/?assets\/(habitaciones|menu)\/[a-zA-Z0-9_./-]+$/.test(ruta) && !ruta.split('/').includes('..')) {
      return new URL(ruta.replace(/^\//, ''), document.baseURI).href;
    }
    if (/^\/?imagenes\/[a-zA-Z0-9_./-]+$/.test(ruta) && !ruta.split('/').includes('..')) {
      const baseApi = environment.apiUrl.replace(/\/api\/?$/, '/');
      return new URL(ruta.replace(/^\//, ''), baseApi).href;
    }
    try {
      const url = new URL(ruta);
      return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
    } catch {
      return null;
    }
  }

  esReferencial(ruta: string | null): boolean {
    return ruta?.startsWith('/assets/habitaciones/referenciales/') ?? false;
  }
}
