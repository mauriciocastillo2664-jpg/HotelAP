import {
  IParametro, REPORTES, compararValores, estadoVigencia, fechaUtc, generarCsv, nombreAccion, nombrePeriodo, prepararFilas,
  temporadasTraslapadas, validarValorParametro, valorLegible
} from './administracion';

describe('modelo de administración', () => {
  const parametro = (clave: string, tipoDato: IParametro['tipoDato']) => ({ clave, tipoDato, descripcion: null });

  it('valida las tarifas del todo incluido sin permitir precios negativos ni precisión extra', () => {
    const tarifa = parametro('TodoIncluidoAdultoPorNoche', 'Decimal');
    expect(validarValorParametro(tarifa, '35000')).toBe('');
    expect(validarValorParametro(tarifa, '35000.001')).toContain('dos decimales');
    expect(validarValorParametro(tarifa, '0')).not.toBe('');
    expect(validarValorParametro(tarifa, '1000001')).not.toBe('');
  });

  it('valida los parámetros como la API', () => {
    expect(validarValorParametro(parametro('IVA', 'Decimal'), '13')).toBe('');
    expect(validarValorParametro(parametro('IVA', 'Decimal'), '13,5')).toContain('punto');
    expect(validarValorParametro(parametro('IVA', 'Decimal'), '101')).toContain('entre 0 y 100');
    expect(validarValorParametro(parametro('MaxNochesPorReserva', 'Entero'), '0')).toContain('al menos 1');
    expect(validarValorParametro(parametro('HorasCancelacionSinCargo', 'Entero'), '0')).toBe('');
    expect(validarValorParametro(parametro('HorasCancelacionSinCargo', 'Entero'), '-2')).toBe('No puede ser negativo.');
    expect(validarValorParametro(parametro('HoraCheckIn', 'Hora'), '3:00')).toContain('HH:mm');
    expect(validarValorParametro(parametro('HoraCheckIn', 'Hora'), '15:00')).toBe('');
    expect(validarValorParametro(parametro('CorreoHotel', 'Texto'), 'reservas')).toBe('Escriba un correo válido.');
    expect(validarValorParametro(parametro('NombreHotel', 'Texto'), '   ')).toBe('Escriba un valor.');
  });

  it('muestra el valor con su unidad', () => {
    expect(valorLegible({ clave: 'IVA', valor: '13', descripcion: null })).toBe('13 %');
    expect(valorLegible({ clave: 'MaxNochesPorReserva', valor: '30', descripcion: null })).toBe('30 noches');
    expect(valorLegible({ clave: 'NombreHotel', valor: 'Palmera Dorada', descripcion: null })).toBe('Palmera Dorada');
  });

  it('calcula la vigencia con fechas incluidas', () => {
    const hoy = '2026-12-04';
    expect(estadoVigencia({ activo: true, fechaInicio: null, fechaFin: null }, hoy)).toBe('vigente');
    expect(estadoVigencia({ activo: true, fechaInicio: '2026-12-04', fechaFin: '2026-12-04' }, hoy)).toBe('vigente');
    expect(estadoVigencia({ activo: true, fechaInicio: '2026-12-05', fechaFin: null }, hoy)).toBe('programado');
    expect(estadoVigencia({ activo: true, fechaInicio: null, fechaFin: '2026-12-03' }, hoy)).toBe('finalizado');
    expect(estadoVigencia({ activo: false, fechaInicio: null, fechaFin: null }, hoy)).toBe('inactivo');
  });

  it('detecta temporadas activas que comparten días', () => {
    const temporadas = [
      { id: 1, nombre: 'Navidad', fechaInicio: '2026-12-15', fechaFin: '2027-01-06', porcentajeRecargo: 25, activo: true },
      { id: 2, nombre: 'Vieja', fechaInicio: '2026-12-20', fechaFin: '2026-12-25', porcentajeRecargo: 5, activo: false }
    ];
    expect(temporadasTraslapadas({ id: 0, fechaInicio: '2027-01-06', fechaFin: '2027-01-10' }, temporadas).map(t => t.id)).toEqual([1]);
    expect(temporadasTraslapadas({ id: 0, fechaInicio: '2027-01-07', fechaFin: '2027-01-10' }, temporadas)).toEqual([]);
    expect(temporadasTraslapadas({ id: 1, fechaInicio: '2026-12-15', fechaFin: '2027-01-06' }, temporadas)).toEqual([]);
  });

  it('traduce las acciones y lee las fechas UTC sin zona', () => {
    expect(nombreAccion('CheckIn')).toBe('Registró una entrada (check-in)');
    expect(nombreAccion('BorrarAlgoNuevo')).toBe('Borrar algo nuevo');
    expect(nombreAccion('Login')).toBe('Inició sesión');
    expect(nombreAccion('Login', 'Fallido')).toBe('Intentó iniciar sesión');
    expect(fechaUtc('2026-12-04T18:00:00').toISOString()).toBe('2026-12-04T18:00:00.000Z');
    expect(fechaUtc('2026-12-04T18:00:00Z').toISOString()).toBe('2026-12-04T18:00:00.000Z');
  });

  it('prepara los campos calculados de los reportes', () => {
    const ingresos = REPORTES.find(reporte => reporte.id === 'ingresos')!;
    const tiempos = REPORTES.find(reporte => reporte.id === 'tiempos')!;
    expect(prepararFilas(ingresos, [{ anio: 2026, mes: 3, total: 10 }])[0]['periodo']).toBe('2026-03');
    expect(nombrePeriodo('2026-03')).toBe('marzo 2026');
    expect(prepararFilas(tiempos, [{ minutosReales: 25, minutosEstimados: 20 }])[0]['diferencia']).toBe(5);
    expect(prepararFilas(tiempos, [{ minutosReales: null, minutosEstimados: 20 }])[0]['diferencia']).toBeNull();
  });

  it('ordena con los vacíos al final y genera CSV con punto y coma', () => {
    expect([3, null, 1].sort(compararValores)).toEqual([1, 3, null]);
    expect(['Ñandú', 'ala', 'Beta'].sort(compararValores)).toEqual(['ala', 'Beta', 'Ñandú']);
    const csv = generarCsv([{ campo: 'a', titulo: 'Nombre', tipo: 'texto' }], [{ a: 'Hola; "mundo"' }], (columna, fila) => String(fila[columna.campo]));
    expect(csv).toBe('﻿Nombre\r\n"Hola; ""mundo"""');
  });
});
