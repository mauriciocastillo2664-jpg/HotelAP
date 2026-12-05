import { ColonesPipe } from './colones.pipe';

describe('ColonesPipe', () => {
  const pipe = new ColonesPipe();

  it('muestra montos con el símbolo ₡ y el formato de Costa Rica', () => {
    const texto = pipe.transform(45000);
    expect(texto.startsWith('₡')).toBeTrue();
    expect(texto.replace(/\s/g, ' ')).toBe('₡45 000,00');
    expect(pipe.transform(12500.5).replace(/\s/g, ' ')).toBe('₡12 500,50');
  });

  it('muestra una raya cuando no hay monto', () => {
    expect(pipe.transform(null)).toBe('—');
    expect(pipe.transform(undefined)).toBe('—');
  });
});
