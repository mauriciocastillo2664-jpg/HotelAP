import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { EMPTY, Observable, expand, map, reduce } from 'rxjs';
import { environment } from '../../environments/environment';
import { IRespuesta } from '../modelo/autenticacion';
import { IFactura } from '../modelo/finanzas';
import {
  ICategoriaPlatillo, ICrearPedido, IDetallePedido, IHistorialPedido, IPagarPedido, IPedido, IPlatillo
} from '../modelo/restaurante';
import { extraerDatos } from './respuesta-api';

const TAMANO_PAGINA = 100;

@Injectable({ providedIn: 'root' })
export class RestauranteService {
  private readonly http = inject(HttpClient);
  private readonly api = environment.apiUrl;

  listarCategorias(): Observable<ICategoriaPlatillo[]> {
    return this.todasLasPaginas(pagina =>
      this.http.get<IRespuesta<ICategoriaPlatillo[]>>(`${this.api}/CategoriaPlatillo/Listar`, {
        params: { pagina, tamanoPagina: TAMANO_PAGINA }
      }));
  }

  crearCategoria(nombre: string): Observable<ICategoriaPlatillo> {
    return this.http.post<IRespuesta<ICategoriaPlatillo>>(`${this.api}/CategoriaPlatillo/Insertar`, { id: 0, nombre, activo: true })
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  modificarCategoria(categoria: ICategoriaPlatillo): Observable<ICategoriaPlatillo> {
    return this.http.put<IRespuesta<ICategoriaPlatillo>>(`${this.api}/CategoriaPlatillo/Modificar`, categoria)
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  // solo con permiso Menu.Editar
  listarPlatillos(): Observable<IPlatillo[]> {
    return this.todasLasPaginas(pagina =>
      this.http.get<IRespuesta<IPlatillo[]>>(`${this.api}/Platillo/Listar`, {
        params: { pagina, tamanoPagina: TAMANO_PAGINA }
      }));
  }

  crearPlatillo(platillo: IPlatillo): Observable<IPlatillo> {
    return this.http.post<IRespuesta<IPlatillo>>(`${this.api}/Platillo/Insertar`, platillo)
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  modificarPlatillo(platillo: IPlatillo): Observable<IPlatillo> {
    return this.http.put<IRespuesta<IPlatillo>>(`${this.api}/Platillo/Modificar`, platillo)
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  // devuelve la dirección donde quedó la imagen
  subirImagenPlatillo(archivo: File): Observable<string> {
    const datos = new FormData();
    datos.append('archivo', archivo, archivo.name);
    return this.http.post<IRespuesta<string>>(`${this.api}/Imagen/Platillo`, datos)
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  // pedidos que el cliente pidió pagar en el hotel; los usa caja
  listarPedidosPorCobrar(): Observable<IPedido[]> {
    return this.http.get<IRespuesta<IPedido[]>>(`${this.api}/PedidoRestaurante/PorCobrar`, {
      params: { pagina: 1, tamanoPagina: 100 }
    }).pipe(map(respuesta => extraerDatos(respuesta)));
  }

  listarPedidosCliente(clienteId: number): Observable<IPedido[]> {
    return this.http.get<IRespuesta<IPedido[]>>(`${this.api}/PedidoRestaurante/cliente/${clienteId}`, {
      params: { pagina: 1, tamanoPagina: TAMANO_PAGINA }
    }).pipe(map(respuesta => extraerDatos(respuesta)));
  }

  obtenerPedido(id: number): Observable<IPedido> {
    return this.http.get<IRespuesta<IPedido>>(`${this.api}/PedidoRestaurante/${id}`)
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  listarDetalles(pedidoId: number): Observable<IDetallePedido[]> {
    return this.http.get<IRespuesta<IDetallePedido[]>>(`${this.api}/DetallePedido/pedido/${pedidoId}`, {
      params: { pagina: 1, tamanoPagina: TAMANO_PAGINA }
    }).pipe(map(respuesta => extraerDatos(respuesta)));
  }

  listarHistorial(pedidoId: number): Observable<IHistorialPedido[]> {
    return this.http.get<IRespuesta<IHistorialPedido[]>>(`${this.api}/HistorialEstadoPedido/pedido/${pedidoId}`, {
      params: { pagina: 1, tamanoPagina: TAMANO_PAGINA }
    }).pipe(map(respuesta => extraerDatos(respuesta)));
  }

  crearPedido(datos: ICrearPedido): Observable<IPedido> {
    return this.http.post<IRespuesta<IPedido>>(`${this.api}/PedidoRestaurante`, datos)
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  cambiarCantidad(pedidoId: number, platilloId: number, cantidadAnterior: number, cantidad: number): Observable<boolean> {
    return this.http.put<IRespuesta<boolean>>(this.api + '/PedidoRestaurante/cantidad', {
      pedidoId, platilloId, cantidadAnterior, cantidad
    }).pipe(map(respuesta => extraerDatos(respuesta)));
  }

  agregarPlatillo(pedidoId: number, platilloId: number, cantidad: number): Observable<boolean> {
    return this.http.post<IRespuesta<boolean>>(`${this.api}/PedidoRestaurante/platillo`, { pedidoId, platilloId, cantidad })
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  cambiarEstado(pedidoId: number, nuevoEstadoId: number): Observable<boolean> {
    return this.http.patch<IRespuesta<boolean>>(`${this.api}/PedidoRestaurante/estado`, { pedidoId, nuevoEstadoId })
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  pagarPedido(datos: IPagarPedido): Observable<IFactura> {
    return this.http.post<IRespuesta<IFactura>>(`${this.api}/PedidoRestaurante/pagar`, datos)
      .pipe(map(respuesta => extraerDatos(respuesta)));
  }

  private todasLasPaginas<T>(consulta: (pagina: number) => Observable<IRespuesta<T[]>>): Observable<T[]> {
    const pedir = (pagina: number) => consulta(pagina).pipe(map(respuesta => ({ pagina, datos: extraerDatos(respuesta) })));
    return pedir(1).pipe(
      expand(resultado => resultado.datos.length === TAMANO_PAGINA ? pedir(resultado.pagina + 1) : EMPTY),
      reduce((todos, resultado) => todos.concat(resultado.datos), [] as T[])
    );
  }
}
