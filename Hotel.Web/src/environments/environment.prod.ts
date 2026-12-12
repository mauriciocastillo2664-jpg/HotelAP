// La web y la API usan HTTPS directamente, tanto en casa como en el punto de acceso del celular.
const servidor = new URL(window.location.origin);
servidor.protocol = 'https:';

export const environment = {
  production: true,
  apiUrl: `${servidor.origin}/Hotel.Api/api`
};
