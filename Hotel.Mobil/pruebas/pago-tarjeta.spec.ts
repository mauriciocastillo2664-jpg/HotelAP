import '@angular/compiler';
import { DestroyRef, Injector } from '@angular/core';
import { FormBuilder } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { of, Subject, throwError } from 'rxjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { PagoTarjetaComponent } from '../src/app/components/pago-tarjeta/pago-tarjeta.component';
import { PagoSimuladoService } from '../src/app/services/pago-simulado.service';
import { ConectividadService } from '../src/app/services/conectividad.service';
import {
  tarjetaDePrueba,
  vencimientoValido
} from '../src/app/components/pago-tarjeta/tarjeta-prueba';
import { ColonesPipe } from '../src/app/pipes/colones.pipe';

function preparar() {
  let pendiente: any = null;
  const enviados: any[] = [];
  let respuesta: any = of({
    estadoAbono: 'Confirmado',
    reservacionId: 1,
    saldo: 0
  });
  const servicio = {
    configuracion: () => of({ habilitado: true }),
    pendiente: () => pendiente,
    preparar: (
      reservacionId: number,
      pedidoId: number,
      tipo: string,
      montoEsperado: number
    ) => {
      pendiente ??= {
        reservacionId,
        pedidoId,
        tipo,
        montoEsperado,
        solicitudId: 'solicitud-de-prueba'
      };
      return pendiente;
    },
    confirmar: (datos: any) => {
      enviados.push({ ...datos });
      return respuesta;
    },
    finalizar: () => {
      pendiente = null;
    }
  };
  const inyector = Injector.create({
    providers: [
      { provide: FormBuilder, useFactory: () => new FormBuilder() },
      { provide: DestroyRef, useValue: { onDestroy: () => () => undefined } },
      { provide: ConectividadService, useValue: { enLinea: () => true } },
      { provide: PagoSimuladoService, useValue: servicio },
      {
        provide: PagoTarjetaComponent,
        useFactory: () => new PagoTarjetaComponent()
      }
    ]
  });
  const componente = inyector.get(PagoTarjetaComponent);
  componente.reservacionId = 1;
  componente.saldo = 1000;
  componente.anticipo = 300;
  componente.ngOnChanges();
  componente.ngOnInit();
  return {
    componente,
    enviados,
    respuesta: (valor: any) => {
      respuesta = valor;
    }
  };
}

test('la tarjeta acepta únicamente el número ficticio y vencimientos válidos', () => {
  assert.equal(tarjetaDePrueba('0000 0000 0000 0000'), true);
  assert.equal(tarjetaDePrueba('4000 1111 2222 3333'), false);
  assert.equal(vencimientoValido('12/30', new Date(2026, 11, 12)), true);
  assert.equal(vencimientoValido('11/26', new Date(2026, 11, 12)), false);
  assert.equal(vencimientoValido('13/30'), false);
});

test('pagar en recepción no llama a registrar pagos', () => {
  const p = preparar();
  p.componente.elegirRecepcion();
  assert.equal(p.componente.pantalla, 'recepcion');
  assert.equal(p.enviados.length, 0);
});

test('no confirma sin datos válidos de tarjeta', () => {
  const p = preparar();
  p.componente.confirmar();
  assert.equal(p.enviados.length, 0);
  assert.ok(p.componente.error);
});

test('el anticipo es la selección inicial y los campos se borran antes de enviar', () => {
  const p = preparar();
  p.componente.usarTarjetaPrueba();
  p.componente.confirmar();
  assert.equal(p.enviados[0].tipo, 'anticipo');
  assert.equal(p.enviados[0].montoEsperado, 300);
  assert.equal(p.componente.formulario.controls.numero.value, '');
  assert.equal(p.componente.formulario.controls.codigo.value, '');
  assert.deepEqual(Object.keys(p.enviados[0]).sort(), [
    'montoEsperado',
    'pedidoId',
    'reservacionId',
    'solicitudId',
    'tipo'
  ]);
});

test('el cliente puede elegir pagar el saldo completo', () => {
  const p = preparar();
  p.componente.cambiarTipo('saldo');
  p.componente.usarTarjetaPrueba();
  p.componente.confirmar();
  assert.equal(p.enviados[0].tipo, 'saldo');
  assert.equal(p.enviados[0].montoEsperado, 1000);
});

test('un resultado perdido conserva exactamente la misma solicitud para reintentar', () => {
  const p = preparar();
  p.respuesta(throwError(() => new HttpErrorResponse({ status: 0 })));
  p.componente.usarTarjetaPrueba();
  p.componente.confirmar();
  const primera = p.enviados[0];
  p.respuesta(of({ estadoAbono: 'Confirmado' }));
  p.componente.confirmar();
  assert.deepEqual(p.enviados[1], primera);
});

test('un cambio de importe requiere actualizar la cuenta', () => {
  const p = preparar();
  let actualizaciones = 0;
  p.componente.actualizar.subscribe(() => actualizaciones++);
  p.respuesta(throwError(() => new HttpErrorResponse({ status: 409 })));
  p.componente.usarTarjetaPrueba();
  p.componente.confirmar();
  assert.equal(actualizaciones, 1);
  assert.equal(p.componente.solicitud, null);
});

test('dos clics mientras se registra envían una sola solicitud', () => {
  const p = preparar();
  const respuesta = new Subject();
  p.respuesta(respuesta);
  p.componente.usarTarjetaPrueba();
  p.componente.confirmar();
  p.componente.confirmar();
  assert.equal(p.enviados.length, 1);
  respuesta.next({ estadoAbono: 'Confirmado' });
  respuesta.complete();
});

test('cambiar de cuenta borra los datos introducidos en el formulario', () => {
  const p = preparar();
  p.componente.usarTarjetaPrueba();
  p.componente.reservacionId = 2;
  p.componente.ngOnChanges();
  assert.equal(p.componente.formulario.controls.numero.value, '');
});

test('un pedido utiliza su saldo, sin opciones de anticipo', () => {
  const p = preparar();
  p.componente.reservacionId = 0;
  p.componente.pedidoId = 8;
  p.componente.ngOnChanges();
  p.componente.usarTarjetaPrueba();
  p.componente.confirmar();
  assert.equal(p.enviados[0].tipo, 'pedido');
  assert.equal(p.enviados[0].pedidoId, 8);
});

test('el formato de montos conserva los dígitos y usa CRC legible', () => {
  const texto = new ColonesPipe().transform(12345678.9);
  assert.match(texto, /CRC/);
  assert.equal(texto.replace(/[^0-9]/g, ''), '1234567890');
});
