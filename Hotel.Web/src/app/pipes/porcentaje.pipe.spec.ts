import { PorcentajePipe } from './porcentaje.pipe';

describe('PorcentajePipe', () => {
  const pipe = new PorcentajePipe();

  it('usa coma decimal y signo opcional', () => {
    expect(pipe.transform(12.5)).toBe('12,5 %');
    expect(pipe.transform(25, true)).toBe('+25 %');
    expect(pipe.transform(0, true)).toBe('0 %');
    expect(pipe.transform(null)).toBe('—');
  });
});
