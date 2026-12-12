import { bootstrapApplication } from '@angular/platform-browser';
import { App } from './app/app';
import { appConfig } from './app/app.config';
import { environment } from './environments/environment';

// Abrir el portal seguro antes de iniciar sesión evita perder la autorización en una redirección de la API.
if (environment.production && window.location.protocol === 'http:') {
  const direccionSegura = new URL(window.location.href);
  direccionSegura.protocol = 'https:';
  window.location.replace(direccionSegura.href);
} else {
  bootstrapApplication(App, appConfig).catch(error => console.error(error));
}
