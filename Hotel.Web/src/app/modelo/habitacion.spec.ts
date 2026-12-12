import { fotoDelTipo, fotosDelTipo } from './habitacion';

describe('fotos por tipo de habitación', () => {
  it('arma la principal, las extra y el baño sin importar tildes ni mayúsculas', () => {
    expect(fotosDelTipo('Doble Estándar').map(foto => foto.url)).toEqual([
      '/assets/habitaciones/doble.jpg',
      '/assets/habitaciones/doble-2.jpg',
      '/assets/habitaciones/doble-bano.jpg'
    ]);
    expect(fotosDelTipo('suite presidencial').length).toBe(5);
  });

  it('un tipo sin fotos no devuelve nada', () => {
    expect(fotosDelTipo('Bungalow')).toEqual([]);
    expect(fotoDelTipo('Bungalow')).toBeNull();
    expect(fotoDelTipo(null)).toBeNull();
  });

  it('la foto del tipo es la principal', () => {
    expect(fotoDelTipo('Familiar')).toBe('/assets/habitaciones/familiar.jpg');
  });
});
