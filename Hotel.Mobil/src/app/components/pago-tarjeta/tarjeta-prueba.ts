export const NUMERO_TARJETA_PRUEBA = '0000000000000000';

export function tarjetaDePrueba(numero: string): boolean {
  return numero.replace(/\s/g, '') === NUMERO_TARJETA_PRUEBA;
}

export function vencimientoValido(valor: string, ahora = new Date()): boolean {
  const partes = /^(0[1-9]|1[0-2])\/(\d{2})$/.exec(valor.trim());
  if (!partes) {
    return false;
  }
  const mes = Number(partes[1]);
  const ano = 2000 + Number(partes[2]);
  return (
    ano > ahora.getFullYear() ||
    (ano === ahora.getFullYear() && mes >= ahora.getMonth() + 1)
  );
}
