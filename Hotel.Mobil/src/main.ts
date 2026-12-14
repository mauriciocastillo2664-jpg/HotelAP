import { bootstrapApplication } from '@angular/platform-browser';
import { Capacitor } from '@capacitor/core';
import { AppComponent } from './app/app.component';
import { appConfig } from './app/app.config';
import { environment } from './environments/environment';

interface ConfiguracionApi {
  apiWeb: string;
  apiDesarrollo: string;
  apiAndroid: string;
}

async function iniciarAplicacion(): Promise<void> {
  const esPublicacionWeb = !Capacitor.isNativePlatform()
    && new URL(document.baseURI).pathname === '/Hotel.Mobil/';
  if (esPublicacionWeb && location.protocol === 'http:') {
    const direccionSegura = new URL(location.href);
    direccionSegura.protocol = 'https:';
    location.replace(direccionSegura.href);
    return;
  }

  const respuesta = await fetch(new URL('configuracion-api.json', document.baseURI), { cache: 'no-store' });
  if (!respuesta.ok) {
    throw new Error('No se pudo cargar la configuración del servidor.');
  }

  const configuracion: ConfiguracionApi = await respuesta.json();
  const esDesarrollo = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  const direccion = Capacitor.isNativePlatform()
    ? configuracion.apiAndroid
    : esDesarrollo ? configuracion.apiDesarrollo : configuracion.apiWeb;

  const url = new URL(direccion, location.origin);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error('La dirección configurada para el servidor no es válida.');
  }

  environment.apiUrl = url.href.replace(/\/$/, '');
  await bootstrapApplication(AppComponent, appConfig);
}

iniciarAplicacion().catch(() => {
  const mensaje = document.createElement('p');
  mensaje.textContent = 'No pudimos iniciar la aplicación. Revise la configuración del servidor y recargue la página.';
  document.body.replaceChildren(mensaje);
});
