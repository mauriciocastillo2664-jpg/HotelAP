import { Pipe, PipeTransform } from '@angular/core';

// en iis la web vive en /Hotel.Web/, así que /assets/ debe quedar relativo al base href
@Pipe({ name: 'rutaImagen', standalone: true })
export class RutaImagenPipe implements PipeTransform {
  transform(ruta: string | null | undefined): string | null {
    const limpia = ruta?.trim();
    if (!limpia) {
      return null;
    }
    return limpia.startsWith('/assets/') ? limpia.slice(1) : limpia;
  }
}
