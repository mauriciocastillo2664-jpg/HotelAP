import '@angular/compiler';
import assert from 'node:assert/strict';
import test from 'node:test';
import { FormBuilder } from '@angular/forms';
import { EMPTY, of, Subject, throwError } from 'rxjs';
import { HabitacionesComponent } from '../src/app/pages/habitaciones/habitaciones.component';
import { MisReservacionesComponent } from '../src/app/pages/mis-reservaciones/mis-reservaciones.component';
import { RestauranteComponent } from '../src/app/pages/restaurante/restaurante.component';

import { MisPedidosComponent } from '../src/app/pages/mis-pedidos/mis-pedidos.component';
import { PersonalComponent } from '../src/app/pages/personal/personal.component';
import { esPersonalMovil } from '../src/app/guards/huesped.guard';
import { instruccionesConMesa } from '../src/app/services/carrito.service';

test('El personal requiere permisos y una cuenta sin cliente', () => {
  const sesion = Object.create(null);
  sesion.usuario = () => ({ clienteId: null });
  sesion.tienePermiso = (permiso: string) => permiso === 'Habitaciones.Leer';
  assert.equal(esPersonalMovil(sesion), false);
  sesion.tienePermiso = (permiso: string) => permiso === 'Pedidos.Gestionar';
  assert.equal(esPersonalMovil(sesion), true);
  sesion.usuario = () => ({ clienteId: 7 });
  assert.equal(esPersonalMovil(sesion), false);
});

test('Servicio no puede saltar preparación ni reabrir un pedido finalizado', () => {
  const pagina = Object.create(PersonalComponent.prototype);
  for (const [estadoPedidoId, esperado] of [[1, 2], [2, null], [3, null], [4, 5], [5, 6], [6, null], [7, null]]) {
    pagina.pedido = { estadoPedidoId };
    assert.equal(pagina.siguiente, esperado);
  }
});

test('Solo se editan pedidos pendientes o confirmados sin factura', () => {
  const pagina = Object.create(MisPedidosComponent.prototype);
  pagina.facturaPedido = () => null;
  for (let estadoPedidoId = 1; estadoPedidoId <= 7; estadoPedidoId++) {
    pagina.seleccionado = { estadoPedidoId };
    assert.equal(pagina.editable, estadoPedidoId <= 2);
  }
  pagina.seleccionado = { estadoPedidoId: 1, todoIncluido: true };
  pagina.pagoPedido = { facturaId: 45 };
  assert.equal(pagina.editable, false);
});

test('No se elimina el último platillo ni se quitan líneas sin confirmar', () => {
  const pagina = Object.create(MisPedidosComponent.prototype);
  pagina.facturaPedido = () => null;
  pagina.seleccionado = { estadoPedidoId: 1, id: 3 };
  pagina.lineas = [{ detalle: { platilloId: 8, cantidad: 1 } }];
  pagina.quitarId = 8;
  pagina.cambiarCantidad(8, -1);
  pagina.quitarId = null;
  pagina.lineas.push({ detalle: { platilloId: 9, cantidad: 1 } });
  pagina.cambiarCantidad(8, -1);
  assert.equal(pagina.guardando, undefined);
});

const visita = {
  fechaInicio: '2026-12-14',
  fechaFin: '2026-12-22',
  cantidadAdultos: 2,
  cantidadNinos: 0
};

test('El catálogo descarta la tarifa anterior y envía ocho noches para dos adultos', () => {
  const pagina = Object.create(HabitacionesComponent.prototype);
  pagina.formulario = new FormBuilder().group(visita);
  pagina.amenidadesSeleccionadas = [];
  pagina.consultaAplicada = { ...visita, fechaFin: '2026-12-15', cantidadAdultos: 1, amenidadIds: [] };
  pagina.conectividad = { enLinea: () => true };
  pagina.dialogo = { nativeElement: { open: false } };
  let parametros;
  pagina.router = { navigate: (_, opciones) => parametros = opciones.queryParams };
  pagina.reservar({ id: 5 });
  assert.equal(parametros, undefined);
  assert.equal(pagina.nochesSeleccionadas, 8);
  pagina.consultaAplicada = { ...visita, amenidadIds: [] };
  pagina.reservar({ id: 5 });
  assert.deepEqual(parametros, {
    habitacion: 5, fechaInicio: visita.fechaInicio, fechaFin: visita.fechaFin, adultos: 2, ninos: 0
  });
  assert.match(pagina.acompanantes(2), /un acompañante adulto/);
  assert.match(pagina.acompanantes(1), /No admite otro adulto/);
});

test('La confirmación exige volver a cotizar al cambiar fechas o personas', () => {
  const pagina = Object.create(MisReservacionesComponent.prototype);
  pagina.formularioBusqueda = new FormBuilder().group(visita);
  pagina.criterios = visita;
  pagina.habitacion = { id: 5 };
  pagina.clienteId = 1;
  pagina.hoy = '2026-12-13';
  pagina.cotizacion = { total: 650598.33 };
  pagina.formularioDatos = new FormBuilder().group({ codigoDescuento: '', observaciones: '', todoIncluido: false });
  pagina.destruir = { onDestroy: () => () => {} };
  const solicitudes = [];
  pagina.servicio = { crear: datos => { solicitudes.push(datos); return EMPTY; } };
  for (const cambio of [{ cantidadAdultos: 1 }, { cantidadNinos: 1 }, { fechaFin: '2026-12-15' }, { fechaInicio: '2026-12-16' }]) {
    pagina.formularioBusqueda.patchValue({ ...visita, ...cambio });
    pagina.confirmarReserva();
  }
  assert.equal(solicitudes.length, 0);
  pagina.formularioBusqueda.patchValue(visita);
  pagina.cotizacion = null;
  pagina.confirmarReserva();
  assert.equal(solicitudes.length, 0);
  pagina.cotizacion = { total: 650598.33 };
  pagina.confirmarReserva();
  assert.equal(pagina.nochesCriterios, 8);
  assert.equal(solicitudes.length, 1);
  assert.equal(solicitudes[0].totalEsperado, 650598.33);
  for (const [campo, valor] of Object.entries(visita)) {
    assert.equal(solicitudes[0][campo], valor);
  }
});

test('Restaurante permite reconsultar, pedir en mesa sin entrada y usar room service tras el check-in', () => {
  const pagina = Object.create(RestauranteComponent.prototype);
  pagina.conectividad = { enLinea: () => true };
  pagina.destruir = { onDestroy: () => () => {} };
  pagina.formulario = new FormBuilder().group({ modalidad: 'Mesa', cargarAHabitacion: false, mesa: '' });
  const pedidos = [];
  pagina.carrito = {
    enviando: () => false, lineas: () => [{}], resultadoIncierto: () => false,
    confirmar: incluido => { pedidos.push(incluido); return EMPTY; }
  };
  pagina.reservaciones = { listarTodas: () => throwError(() => new Error()) };
  pagina.consultarCobertura();
  assert.ok(pagina.errorCobertura);
  pagina.reservaciones.listarTodas = () => of([]);
  pagina.consultarCobertura();
  assert.equal(pagina.errorCobertura, '');
  pagina.confirmar();
  assert.equal(pagina.errorPedido, 'Elija la mesa en la que se encuentra.');
  pagina.formulario.patchValue({ mesa: 'Mesa 3' });
  pagina.confirmar();
  pagina.formulario.patchValue({ modalidad: 'RoomService' });
  pagina.confirmar();
  assert.deepEqual(pedidos, [false]);
  pagina.reservaciones.listarTodas = () => of([{ estadoReservacionId: 3, todoIncluido: true }]);
  pagina.consultarCobertura();
  pagina.confirmar();
  assert.deepEqual(pedidos, [false, true]);
});

test('Una respuesta tardía no reemplaza el total del plan nuevo', () => {
  const pagina = Object.create(MisReservacionesComponent.prototype);
  pagina.formularioBusqueda = new FormBuilder().group(visita);
  pagina.formularioDatos = new FormBuilder().group({ codigoDescuento: '', observaciones: '', todoIncluido: false });
  pagina.criterios = visita;
  pagina.habitacion = { id: 5 };
  pagina.clienteId = 1;
  pagina.destruir = { onDestroy: () => () => {} };
  const primera = new Subject();
  const segunda = new Subject();
  pagina.servicio = { cotizar: datos => datos.todoIncluido ? segunda : primera };
  pagina.actualizarPrecio();
  pagina.formularioDatos.patchValue({ todoIncluido: true });
  pagina.actualizarPrecio();
  segunda.next({ porcentajeIva: 13, porcentajeAnticipo: 25, total: 1200000 });
  segunda.complete();
  primera.next({ total: 5 });
  assert.equal(pagina.cotizacion.total, 1200000);
  assert.equal(pagina.cotizacion.porcentajeIva, 13);
  assert.equal(pagina.cotizacion.porcentajeAnticipo, 25);
  pagina.servicio.cotizar = () => throwError(() => new Error());
  pagina.actualizarPrecio();
  assert.equal(pagina.cotizacion, null);
  assert.equal(pagina.cotizando, false);
  assert.ok(pagina.errorReserva);
});

test('La mesa elegida llega a cocina y caja al inicio de las instrucciones', () => {
  const base = { modalidad: 'Mesa' as const, cargarAHabitacion: false, fechaHoraDeseada: '', codigoDescuento: '' };
  assert.equal(instruccionesConMesa({ ...base, mesa: 'Mesa 3', instrucciones: '' }), 'Mesa: Mesa 3');
  assert.equal(instruccionesConMesa({ ...base, mesa: 'Mesa 3', instrucciones: ' Sin hielo ' }), 'Mesa: Mesa 3. Sin hielo');
  assert.equal(instruccionesConMesa({ ...base, modalidad: 'Piscina', mesa: 'Mesa 3', instrucciones: '' }), null);
  assert.equal(instruccionesConMesa({ ...base, mesa: '', instrucciones: 'Sin hielo' }), 'Sin hielo');
});
