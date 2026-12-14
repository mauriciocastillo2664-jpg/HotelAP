export function numeroTarjetaValido(numero: string): boolean {
  const valor = numero.trim();
  if (!/^[0-9 -]+$/.test(valor)) {
    return false;
  }
  const digitos = valor.replace(/[ -]/g, '');
  if (!/^\d{13,19}$/.test(digitos) || /^(\d)\1+$/.test(digitos)) {
    return false;
  }

  // Luhn detecta errores de digitación sin consultar a un banco.
  let suma = 0;
  let duplicar = false;
  for (let indice = digitos.length - 1; indice >= 0; indice--) {
    let digito = Number(digitos[indice]);
    if (duplicar) {
      digito *= 2;
      if (digito > 9) {
        digito -= 9;
      }
    }
    suma += digito;
    duplicar = !duplicar;
  }
  return suma % 10 === 0;
}

export function formatearVencimiento(valor: string): string {
  const digitos = valor.replace(/\D/g, '').slice(0, 4);
  if (digitos.length <= 2) {
    return digitos;
  }
  return digitos.slice(0, 2) + '/' + digitos.slice(2);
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
