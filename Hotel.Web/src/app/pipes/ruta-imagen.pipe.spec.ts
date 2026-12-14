import { RutaImagenPipe } from './ruta-imagen.pipe';

describe('RutaImagenPipe', () => {
  const pipe = new RutaImagenPipe();

  it('quita la barra inicial de los assets y deja las demás direcciones igual', () => {
    expect(pipe.transform('/assets/menu/cafe.jpg')).toBe('assets/menu/cafe.jpg');
    expect(pipe.transform('assets/menu/cafe.jpg')).toBe('assets/menu/cafe.jpg');
    expect(pipe.transform('https://localhost/Hotel.Api/imagenes/platillos/b.jpg'))
      .toBe('https://localhost/Hotel.Api/imagenes/platillos/b.jpg');
    expect(pipe.transform('  ')).toBeNull();
    expect(pipe.transform(null)).toBeNull();
  });
});
