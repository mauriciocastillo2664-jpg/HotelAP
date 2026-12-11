import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../environments/environment';
import { IPlatillo } from '../modelo/restaurante';
import { RestauranteService } from './restaurante.service';

describe('RestauranteService', () => {
  let servicio: RestauranteService;
  let http: HttpTestingController;
  const api = environment.apiUrl;
  const ok = (data: unknown) => ({ success: true, data, error: '', estadoHttp: 200 });

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    servicio = TestBed.inject(RestauranteService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('listarPlatillos recorre todas las páginas', () => {
    let resultado: IPlatillo[] = [];
    servicio.listarPlatillos().subscribe(platillos => resultado = platillos);
    const primera = http.expectOne(`${api}/Platillo/Listar?pagina=1&tamanoPagina=100`);
    primera.flush(ok(Array.from({ length: 100 }, (_, i) => ({ id: i + 1 }))));
    http.expectOne(`${api}/Platillo/Listar?pagina=2&tamanoPagina=100`).flush(ok([{ id: 101 }]));
    expect(resultado.length).toBe(101);
  });

  it('subirImagenPlatillo manda el archivo como formulario y devuelve la dirección', () => {
    let direccion = '';
    const archivo = new File(['x'], 'cafe.jpg', { type: 'image/jpeg' });
    servicio.subirImagenPlatillo(archivo).subscribe(url => direccion = url);
    const solicitud = http.expectOne(`${api}/Imagen/Platillo`);
    expect(solicitud.request.method).toBe('POST');
    expect((solicitud.request.body as FormData).get('archivo')).toEqual(jasmine.any(File));
    solicitud.flush(ok('https://localhost:7076/imagenes/platillos/b.jpg'));
    expect(direccion).toBe('https://localhost:7076/imagenes/platillos/b.jpg');
  });

  it('crearCategoria envía una categoría activa', () => {
    servicio.crearCategoria('Postres').subscribe();
    const solicitud = http.expectOne(`${api}/CategoriaPlatillo/Insertar`);
    expect(solicitud.request.method).toBe('POST');
    expect(solicitud.request.body).toEqual({ id: 0, nombre: 'Postres', activo: true });
    solicitud.flush(ok({ id: 7, nombre: 'Postres', activo: true }));
  });

  it('agregarPlatillo, cambiarEstado y pagarPedido usan los endpoints de pedidos', () => {
    servicio.agregarPlatillo(4, 9, 2).subscribe();
    const agregar = http.expectOne(`${api}/PedidoRestaurante/platillo`);
    expect(agregar.request.body).toEqual({ pedidoId: 4, platilloId: 9, cantidad: 2 });
    agregar.flush(ok(true));

    servicio.cambiarEstado(4, 2).subscribe();
    const estado = http.expectOne(`${api}/PedidoRestaurante/estado`);
    expect(estado.request.method).toBe('PATCH');
    expect(estado.request.body).toEqual({ pedidoId: 4, nuevoEstadoId: 2 });
    estado.flush(ok(true));

    const pago = { pedidoId: 4, metodoPagoId: 1, referencia: null, ultimosDigitos: null };
    servicio.pagarPedido(pago).subscribe();
    const pagar = http.expectOne(`${api}/PedidoRestaurante/pagar`);
    expect(pagar.request.body).toEqual(pago);
    pagar.flush(ok({ id: 1 }));
  });

  it('obtenerPedido y listarDetalles consultan el pedido', () => {
    servicio.obtenerPedido(5).subscribe();
    http.expectOne(`${api}/PedidoRestaurante/5`).flush(ok({ id: 5 }));
    servicio.listarDetalles(5).subscribe();
    http.expectOne(`${api}/DetallePedido/pedido/5?pagina=1&tamanoPagina=100`).flush(ok([]));
  });
});
