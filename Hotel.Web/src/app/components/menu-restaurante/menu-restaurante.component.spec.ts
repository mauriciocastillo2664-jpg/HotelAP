import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { ICategoriaPlatillo, IPlatillo } from '../../modelo/restaurante';
import { RestauranteService } from '../../services/restaurante.service';
import { MenuRestauranteComponent } from './menu-restaurante.component';

describe('MenuRestauranteComponent', () => {
  let componente: MenuRestauranteComponent;
  let servicio: jasmine.SpyObj<RestauranteService>;

  const categorias: ICategoriaPlatillo[] = [
    { id: 1, nombre: 'Bebidas', activo: true },
    { id: 2, nombre: 'Platos fuertes', activo: true }
  ];
  const platillo = (id: number, nombre: string, categoriaId: number, extra: Partial<IPlatillo> = {}): IPlatillo => ({
    id, nombre, categoriaId, descripcion: null, precio: 3500, imagenUrl: null, tiempoPreparacion: 15,
    esBebida: false, disponible: true, activo: true, ...extra
  });

  beforeEach(() => {
    servicio = jasmine.createSpyObj<RestauranteService>('RestauranteService', [
      'listarCategorias', 'listarPlatillos', 'crearPlatillo', 'modificarPlatillo', 'crearCategoria', 'modificarCategoria',
      'subirImagenPlatillo'
    ]);
    servicio.listarCategorias.and.returnValue(of(categorias));
    servicio.listarPlatillos.and.returnValue(of([
      platillo(1, 'Limonada', 1), platillo(2, 'Casado', 2), platillo(3, 'Olla de carne', 2, { activo: false })
    ]));
    servicio.modificarPlatillo.and.callFake(p => of(p));
    servicio.crearPlatillo.and.callFake(p => of({ ...p, id: 10 }));
    TestBed.configureTestingModule({ providers: [{ provide: RestauranteService, useValue: servicio }] });
    componente = TestBed.runInInjectionContext(() => new MenuRestauranteComponent());
    componente.ngOnInit();
  });

  it('carga el menú y oculta los inactivos por defecto', () => {
    expect(componente.totalVisibles).toBe(2);
    expect(componente.contarPlatillos(2)).toBe(1);
    componente.soloActivos = false;
    expect(componente.filtrados.map(p => p.id)).toEqual([1, 2, 3]);
    componente.filtrarCategoria(2);
    expect(componente.filtrados.map(p => p.nombre)).toEqual(['Casado', 'Olla de carne']);
  });

  it('crea un platillo con los textos limpios', () => {
    componente.nuevoPlatillo();
    componente.formulario.patchValue({ nombre: '  Gallo pinto ', categoriaId: 2, precio: 2500.5, descripcion: '  ' });
    componente.guardar();
    expect(servicio.crearPlatillo).toHaveBeenCalledWith(jasmine.objectContaining({
      id: 0, nombre: 'Gallo pinto', categoriaId: 2, precio: 2500.5, descripcion: null, activo: true
    }));
    expect(componente.platillos.some(p => p.id === 10)).toBeTrue();
    expect(componente.editorAbierto).toBeFalse();
  });

  function elegir(archivo: File): void {
    componente.elegirImagen({ target: { files: [archivo], value: 'x' } } as unknown as Event);
  }

  it('sube la imagen del dispositivo al guardar y usa la dirección que devuelve la api', () => {
    servicio.subirImagenPlatillo.and.returnValue(of('https://localhost:7076/imagenes/platillos/a.jpg'));
    componente.nuevoPlatillo();
    componente.formulario.patchValue({ nombre: 'Casado', categoriaId: 2, precio: 4500 });
    const archivo = new File(['x'], 'casado.jpg', { type: 'image/jpeg' });
    elegir(archivo);
    expect(componente.imagenActual).toMatch(/^blob:/);
    expect(servicio.subirImagenPlatillo).not.toHaveBeenCalled();
    componente.guardar();
    expect(servicio.subirImagenPlatillo).toHaveBeenCalledWith(archivo);
    expect(servicio.crearPlatillo).toHaveBeenCalledWith(jasmine.objectContaining({
      imagenUrl: 'https://localhost:7076/imagenes/platillos/a.jpg'
    }));
    expect(componente.archivoImagen).toBeNull();
  });

  it('rechaza archivos que no son imagen o pasan de 2 MB', () => {
    componente.nuevoPlatillo();
    elegir(new File(['x'], 'menu.pdf', { type: 'application/pdf' }));
    expect(componente.archivoImagen).toBeNull();
    expect(componente.errorImagen).toContain('JPG, PNG o WebP');
    elegir(new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'grande.png', { type: 'image/png' }));
    expect(componente.archivoImagen).toBeNull();
  });

  it('valida precio y nombre antes de guardar', () => {
    componente.nuevoPlatillo();
    componente.formulario.patchValue({ nombre: '   ', precio: 10.123 });
    componente.guardar();
    expect(servicio.crearPlatillo).not.toHaveBeenCalled();
    expect(componente.campoInvalido('nombre')).toBeTrue();
    expect(componente.campoInvalido('precio')).toBeTrue();
  });

  it('avisa si el nombre ya existe', () => {
    servicio.modificarPlatillo.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409 })));
    componente.editar(componente.platillos[1]);
    componente.formulario.patchValue({ nombre: 'Limonada' });
    componente.guardar();
    expect(componente.error).toBe('Ya existe un platillo con ese nombre.');
  });

  it('marca un platillo como agotado', () => {
    componente.cambiarDisponible(componente.platillos[0]);
    expect(servicio.modificarPlatillo).toHaveBeenCalledWith(jasmine.objectContaining({ id: 1, disponible: false }));
    expect(componente.agotados).toBe(1);
    expect(componente.mensaje).toContain('agotado');
  });

  it('desactiva un platillo tras confirmar', () => {
    componente.prepararPlatillo(componente.platillos[0]);
    expect(componente.nombreAccion).toBe('Limonada');
    componente.confirmarAccion();
    expect(servicio.modificarPlatillo).toHaveBeenCalledWith(jasmine.objectContaining({ id: 1, activo: false }));
    expect(componente.accion).toBeNull();
    expect(componente.totalVisibles).toBe(1);
  });

  it('crea una categoría', () => {
    servicio.crearCategoria.and.returnValue(of({ id: 3, nombre: 'Antojos', activo: true }));
    componente.nuevaCategoria();
    componente.formularioCategoria.setValue({ nombre: ' Antojos ' });
    componente.guardarCategoria();
    expect(servicio.crearCategoria).toHaveBeenCalledWith('Antojos');
    expect(componente.categorias.map(c => c.nombre)).toEqual(['Antojos', 'Bebidas', 'Platos fuertes']);
  });
});
