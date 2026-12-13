export function numeroTarjetaValido(numero: string): boolean {
  const valor = numero.trim();
  if (!/^[0-9 -]+$/.test(valor)) {
    return false;
  }
  const digitos = valor.replace(/[ -]/g, '');
  return /^\d{13,19}$/.test(digitos);
}

export function vencimientoValido(valor: string, ahora = new Date()): boolean {
  const partes = /^(0[1-9]|1[0-2])\/?(\d{2})$/.exec(valor.trim());
  if (!partes) {
    return false;
  }
  const mes = Number(partes[1]);
  const ano = 2000 + Number(partes[2]);
  return ano > ahora.getFullYear()
    || (ano === ahora.getFullYear() && mes >= ahora.getMonth() + 1);
}
