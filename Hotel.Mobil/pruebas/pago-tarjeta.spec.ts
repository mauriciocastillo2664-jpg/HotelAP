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
  formatearVencimiento,
  numeroTarjetaValido,
  vencimientoValido
} from '../src/app/components/pago-tarjeta/validacion-tarjeta';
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

function completarTarjeta(componente: PagoTarjetaComponent): void {
  const ano = String((new Date().getFullYear() + 2) % 100).padStart(2, '0');
  componente.formulario.setValue({
    titular: 'Persona de ejemplo',
    numero: '4111111111111111',
    vencimiento: `12/${ano}`,
    codigo: '123'
  });
}

test('valida longitud y dígito de control, con espacios o guiones opcionales', () => {
  assert.equal(numeroTarjetaValido('4111 1111 1111 1111'), true);
  assert.equal(numeroTarjetaValido('3782-822463-10005'), true);
  assert.equal(numeroTarjetaValido('0000 0000 0000 0000'), false);
  assert.equal(numeroTarjetaValido('4111111111111112'), false);
  assert.equal(numeroTarjetaValido('123456789012'), false);
  assert.equal(numeroTarjetaValido('12345678901234567890'), false);
  assert.equal(numeroTarjetaValido('1234abcd56789012'), false);
  assert.equal(numeroTarjetaValido(''), false);
});

test('inserta la barra del vencimiento y permite borrar el año', () => {
  assert.equal(formatearVencimiento('1229'), '12/29');
  assert.equal(formatearVencimiento('12/29'), '12/29');
  assert.equal(formatearVencimiento('12/2'), '12/2');
  assert.equal(formatearVencimiento('12/'), '12');
  assert.equal(formatearVencimiento('122999'), '12/29');
});

test('valida el vencimiento hasta el último día del mes', () => {
  const diciembre = new Date(2026, 11, 31, 23, 59);
  assert.equal(vencimientoValido('1229', diciembre), true);
  assert.equal(vencimientoValido('12/26', diciembre), true);
  assert.equal(vencimientoValido('12/26', new Date(2027, 0, 1)), false);
  assert.equal(vencimientoValido('11/26', diciembre), false);
  assert.equal(vencimientoValido('00/30', diciembre), false);
  assert.equal(vencimientoValido('13/30', diciembre), false);
  assert.equal(vencimientoValido('12/3', diciembre), false);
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
  completarTarjeta(p.componente);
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
  completarTarjeta(p.componente);
  p.componente.confirmar();
  assert.equal(p.enviados[0].tipo, 'saldo');
  assert.equal(p.enviados[0].montoEsperado, 1000);
});

test('un resultado perdido conserva exactamente la misma solicitud para reintentar', () => {
  const p = preparar();
  p.respuesta(throwError(() => new HttpErrorResponse({ status: 0 })));
  completarTarjeta(p.componente);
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
  completarTarjeta(p.componente);
  p.componente.confirmar();
  assert.equal(actualizaciones, 1);
  assert.equal(p.componente.solicitud, null);
});

test('dos clics mientras se registra envían una sola solicitud', () => {
  const p = preparar();
  const respuesta = new Subject();
  p.respuesta(respuesta);
  completarTarjeta(p.componente);
  p.componente.confirmar();
  p.componente.confirmar();
  assert.equal(p.enviados.length, 1);
  respuesta.next({ estadoAbono: 'Confirmado' });
  respuesta.complete();
});

test('cambiar de cuenta borra los datos introducidos en el formulario', () => {
  const p = preparar();
  completarTarjeta(p.componente);
  p.componente.reservacionId = 2;
  p.componente.ngOnChanges();
  assert.equal(p.componente.formulario.controls.numero.value, '');
});

test('un pedido utiliza su saldo, sin opciones de anticipo', () => {
  const p = preparar();
  p.componente.reservacionId = 0;
  p.componente.pedidoId = 8;
  p.componente.ngOnChanges();
  completarTarjeta(p.componente);
  p.componente.confirmar();
  assert.equal(p.enviados[0].tipo, 'pedido');
  assert.equal(p.enviados[0].pedidoId, 8);
});

test('el formato de montos conserva los dígitos y usa el signo de colón', () => {
  const texto = new ColonesPipe().transform(12345678.9);
  assert.match(texto, /₡/);
  assert.equal(texto.replace(/[^0-9]/g, ''), '1234567890');
});


test('acepta un código de cuatro dígitos y vencimiento sin barra', () => {
  const p = preparar();
  completarTarjeta(p.componente);
  p.componente.formulario.patchValue({ codigo: '1234', vencimiento: '12' + String((new Date().getFullYear() + 2) % 100) });
  p.componente.confirmar();
  assert.equal(p.enviados.length, 1);
});

test('rechaza códigos incompletos, nombres vacíos, números cortos y tarjetas vencidas', () => {
  for (const invalido of [
    { codigo: '12' }, { codigo: '12345' }, { titular: '   ' },
    { numero: '123456' }, { numero: '4111111111111112' },
    { numero: '1234567890123456a' }, { vencimiento: '01/20' }
  ]) {
    const p = preparar();
    completarTarjeta(p.componente);
    p.componente.formulario.patchValue(invalido);
    p.componente.confirmar();
    assert.equal(p.enviados.length, 0);
    assert.ok(p.componente.error);
  }
});
