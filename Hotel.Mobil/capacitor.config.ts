import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'cr.ac.hotelpalmeradorada.huespedes',
  appName: 'Palmera Dorada',
  webDir: 'www/browser',
  // El contenido local y la API utilizan HTTPS.
  server: {
    androidScheme: 'https'
  }
};

export default config;
