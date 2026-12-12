import { ApplicationConfig, inject, provideAppInitializer, provideBrowserGlobalErrorListeners, provideZoneChangeDetection } from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { autenticacionInterceptor } from './auth/autenticacion.interceptor';
import { routes } from './app.routes';
import { AutenticacionService } from './services/autenticacion.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(routes),
    provideHttpClient(withInterceptors([autenticacionInterceptor])),
    provideAppInitializer(() => inject(AutenticacionService).restaurarSesion())
  ]
};
