import '@angular/compiler';
import { Injector } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { firstValueFrom, of, Subject, throwError } from 'rxjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { environment } from '../src/environments/environment';
import {
  AlmacenSesionSeguraService,
  IPuenteSesionSegura,
  PUENTE_SESION_SEGURA
} from '../src/app/services/almacen-sesion-segura.service';
import { AutenticacionService } from '../src/app/services/autenticacion.service';
import { ISesionAutenticada } from '../src/app/models/autenticacion';
import { mensajeErrorApi, mensajeErrorInicioSesion } from '../src/app/services/respuesta-api';

environment.apiUrl = 'https://hotel.example.invalid/api';
const fechaFutura = () => new Date(Date.now() + 86400000).toISOString();
const token = (letra = 'a') => letra.repeat(64);
const guardada = () =>
  JSON.stringify({
    version: 1,
    api: environment.apiUrl,
    refreshToken: token(),
    refreshTokenExpiraUtc: fechaFutura()
  });
const sesion = (letra = 'b'): ISesionAutenticada => ({
  accessToken: 'access-ficticio-' + letra,
  accessTokenExpiraUtc: new Date(Date.now() + 600000).toISOString(),
  refreshToken: token(letra),
  refreshTokenExpiraUtc: fechaFutura(),
  usuario: {
    id: 7,
    nombreUsuario: 'prueba',
    nombres: 'Persona',
    apellidos: 'Prueba',
    email: 'prueba@example.invalid',
    clienteId: 3,
    roles: ['Huesped'],
    permisos: ['Perfil.Propio']
  }
});
const respuesta = (valor = sesion()) => ({
  success: true,
  data: valor,
  error: '',
  estadoHttp: 200
});
const errorHttp = (estado: number) => new HttpErrorResponse({ status: estado });

function preparar(inicial: string | null = null, nativo = true) {
  let disco = inicial;
  let guardarFalla = false;
  const escrituras: string[] = [];
  const solicitudes: { url: string; datos: any }[] = [];
  const navegaciones: string[] = [];
  let responder = (_url: string, _datos: any): any => of(respuesta());
  const puente: IPuenteSesionSegura = {
    disponible: nativo,
    leer: async () => ({ valor: disco }),
    guardar: async (datos) => {
      if (guardarFalla) throw new Error('Fallo de almacén de prueba.');
      disco = datos.valor;
      escrituras.push(datos.valor);
    },
    eliminar: async () => {
      disco = null;
    }
  };
  const inyector = Injector.create({
    providers: [
      { provide: PUENTE_SESION_SEGURA, useValue: puente },
      {
        provide: AlmacenSesionSeguraService,
        useFactory: () => new AlmacenSesionSeguraService()
      },
      {
        provide: AutenticacionService,
        useFactory: () => new AutenticacionService()
      },
      {
        provide: HttpClient,
        useValue: {
          post: (url: string, datos: any) => {
            solicitudes.push({ url, datos });
            return responder(url, datos);
          }
        }
      },
      {
        provide: Router,
        useValue: {
          navigateByUrl: async (ruta: string) => {
            navegaciones.push(ruta);
            return true;
          }
        }
      }
    ]
  });
  const auth = inyector.get(AutenticacionService);
  const almacen = inyector.get(AlmacenSesionSeguraService);
  return {
    auth,
    almacen,
    puente,
    solicitudes,
    escrituras,
    navegaciones,
    disco: () => disco,
    fallarGuardado: () => {
      guardarFalla = true;
    },
    responder: (funcion: typeof responder) => {
      responder = funcion;
    }
  };
}

test('restaura con la API y reemplaza el refresh; no persiste access token ni datos del huésped', async () => {
  const p = preparar(guardada());
  await p.auth.inicializar();
  assert.equal(p.auth.autenticado(), false);
  assert.equal(await p.auth.recuperarSesion(), true);
  assert.equal(p.solicitudes.length, 1);
  assert.equal(p.solicitudes[0].datos.refreshToken, token());
  const registro = JSON.parse(p.disco()!);
  assert.equal(registro.refreshToken, token('b'));
  assert.deepEqual(Object.keys(registro).sort(), [
    'api',
    'refreshToken',
    'refreshTokenExpiraUtc',
    'version'
  ]);
  assert.equal(p.auth.usuario()!.clienteId, 3);
});

test('la web utiliza sólo memoria y no llama al puente nativo', async () => {
  const p = preparar(null, false);
  p.puente.guardar = async () => {
    throw new Error('No debe llamarse.');
  };
  p.puente.leer = async () => {
    throw new Error('No debe llamarse.');
  };
  p.puente.eliminar = async () => {
    throw new Error('No debe llamarse.');
  };
  await p.auth.inicializar();
  await firstValueFrom(p.auth.login(' prueba ', 'contraseña de prueba'));
  assert.equal(p.auth.autenticado(), true);
  assert.equal(p.disco(), null);
  assert.equal(p.solicitudes[0].datos.identificador, 'prueba');
});

test('un fallo de red conserva la sesión cifrada y permite recuperar después', async () => {
  const p = preparar(guardada());
  p.responder(() => throwError(() => errorHttp(0)));
  assert.equal(await p.auth.recuperarSesion(), false);
  assert.equal(p.auth.recuperacionPendiente(), true);
  assert.ok(p.disco());
  assert.equal(p.auth.autenticado(), false);
  p.responder(() => of(respuesta()));
  assert.equal(await p.auth.recuperarSesion(), true);
});

test('un error temporal del servidor conserva el refresh guardado', async () => {
  const p = preparar(guardada());
  p.responder(() => throwError(() => errorHttp(503)));
  await p.auth.recuperarSesion();
  assert.ok(p.disco());
  assert.equal(p.auth.recuperacionPendiente(), true);
});

test('una sesión revocada se elimina sin entrar a rutas privadas', async () => {
  const p = preparar(guardada());
  p.responder(() => throwError(() => errorHttp(401)));
  assert.equal(await p.auth.recuperarSesion(), false);
  assert.equal(p.auth.recuperacionPendiente(), false);
  assert.equal(p.auth.autenticado(), false);
  assert.equal(p.disco(), null);
});

test('una sesión vencida localmente se elimina sin enviarla al servidor', async () => {
  const datos = JSON.parse(guardada());
  datos.refreshTokenExpiraUtc = '2020-01-01T00:00:00Z';
  const p = preparar(JSON.stringify(datos));
  assert.equal(await p.auth.recuperarSesion(), false);
  assert.equal(p.solicitudes.length, 0);
  assert.equal(p.disco(), null);
});

test('un cambio de servidor elimina la credencial anterior sin enviarla', async () => {
  const datos = JSON.parse(guardada());
  datos.api = 'https://otro.example.invalid/api';
  const p = preparar(JSON.stringify(datos));
  await p.auth.recuperarSesion();
  assert.equal(p.solicitudes.length, 0);
  assert.equal(p.disco(), null);
});

test('rechaza datos corruptos o de otra versión', async () => {
  for (const valor of ['{invalido', 'null', '[]', '{"version":2}']) {
    const p = preparar(valor);
    assert.equal(await p.auth.recuperarSesion(), false);
    assert.equal(p.disco(), null);
    assert.equal(p.solicitudes.length, 0);
  }
});

test('varias recuperaciones comparten una única rotación', async () => {
  const p = preparar(guardada());
  const resultado = new Subject();
  p.responder(() => resultado);
  const uno = p.auth.recuperarSesion();
  const dos = p.auth.recuperarSesion();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(p.solicitudes.length, 1);
  resultado.next(respuesta());
  resultado.complete();
  assert.deepEqual(await Promise.all([uno, dos]), [true, true]);
});

test('cerrar sin conexión borra primero la copia local', async () => {
  const p = preparar(guardada());
  await p.auth.inicializar();
  p.responder(() => {
    assert.equal(p.disco(), null);
    return throwError(() => errorHttp(0));
  });
  await assert.rejects(firstValueFrom(p.auth.cerrarSesion()));
  assert.equal(p.auth.autenticado(), false);
  assert.equal(p.disco(), null);
  assert.equal(p.auth.recuperacionPendiente(), false);
});

test('cerrar espera la renovación pendiente y revoca el refresh más reciente', async () => {
  const p = preparar(guardada());
  const pendiente = new Subject();
  p.responder((url) =>
    url.endsWith('/Renovar') ? pendiente : of({ success: true })
  );
  const recuperacion = p.auth.recuperarSesion();
  await new Promise((resolve) => setTimeout(resolve, 0));
  const salida = firstValueFrom(p.auth.cerrarSesion());
  pendiente.next(respuesta());
  pendiente.complete();
  await Promise.all([recuperacion, salida]);
  assert.equal(p.solicitudes.at(-1)!.datos.refreshToken, token('b'));
  assert.equal(p.disco(), null);
  assert.equal(p.auth.autenticado(), false);
});

test('una respuesta tardía no revive una sesión finalizada', async () => {
  const p = preparar(guardada());
  const pendiente = new Subject();
  p.responder(() => pendiente);
  const recuperacion = p.auth.recuperarSesion();
  await new Promise((resolve) => setTimeout(resolve, 0));
  p.auth.finalizarSesion(false);
  pendiente.next(respuesta());
  pendiente.complete();
  assert.equal(await recuperacion, false);
  await p.almacen.leer();
  assert.equal(p.auth.autenticado(), false);
  assert.equal(p.disco(), null);
});

test('un borrado durante el guardado no deja el refresh en el dispositivo', async () => {
  const p = preparar();
  let terminar!: () => void;
  const original = p.puente.guardar;
  p.puente.guardar = async (datos) => {
    await new Promise<void>((resolve) => (terminar = resolve));
    await original(datos);
  };
  const ingreso = firstValueFrom(
    p.auth.login('prueba', 'contraseña de prueba')
  );
  await new Promise((resolve) => setTimeout(resolve, 0));
  p.auth.finalizarSesion(false);
  terminar();
  await assert.rejects(ingreso);
  await p.almacen.leer();
  assert.equal(p.disco(), null);
  assert.equal(p.auth.autenticado(), false);
});

test('un fallo al guardar permite continuar en memoria y avisa al usuario', async () => {
  const p = preparar();
  p.fallarGuardado();
  await firstValueFrom(p.auth.login('prueba', 'contraseña de prueba'));
  assert.equal(p.auth.autenticado(), true);
  assert.equal(p.disco(), null);
  assert.match(p.auth.avisoSesion(), /ingresar al abrir/);
});

test('la inicialización tardía no reemplaza un inicio de sesión nuevo', async () => {
  const p = preparar(guardada());
  let leer!: () => void;
  const original = p.puente.leer;
  p.puente.leer = async () => {
    const valor = await original();
    await new Promise<void>((resolve) => (leer = resolve));
    return valor;
  };
  const inicializacion = p.auth.inicializar();
  await new Promise((resolve) => setTimeout(resolve, 0));
  const ingreso = firstValueFrom(p.auth.login('nuevo', 'contraseña de prueba'));
  leer();
  await Promise.all([inicializacion, ingreso]);
  assert.equal(p.auth.autenticado(), true);
  assert.equal(p.auth.recuperacionPendiente(), false);
  assert.equal(JSON.parse(p.disco()!).refreshToken, token('b'));
});

test('un cierre viejo no borra una cuenta nueva iniciada mientras esperaba renovación', async () => {
  const p = preparar(guardada());
  const pendiente = new Subject();
  p.responder((url) =>
    url.endsWith('/Renovar') ? pendiente : of(respuesta(sesion('c')))
  );
  const recuperacion = p.auth.recuperarSesion();
  await new Promise((resolve) => setTimeout(resolve, 0));
  const salida = firstValueFrom(p.auth.cerrarSesion());
  await firstValueFrom(p.auth.login('nueva', 'contraseña de prueba'));
  pendiente.next(respuesta());
  pendiente.complete();
  await Promise.all([recuperacion, salida]);
  assert.equal(p.auth.obtenerAccessToken(), sesion('c').accessToken);
  assert.equal(JSON.parse(p.disco()!).refreshToken, token('c'));
});

test('el cierre iniciado termina el borrado aunque se destruya la pantalla', async () => {
  const p = preparar(guardada());
  await p.auth.inicializar();
  const servidor = new Subject();
  p.responder(() => servidor);
  const suscripcion = p.auth
    .cerrarSesion()
    .subscribe({ error: () => undefined });
  suscripcion.unsubscribe();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(p.disco(), null);
  assert.equal(p.auth.autenticado(), false);
  servidor.next({ success: true });
  servidor.complete();
});

test('un fallo de escritura antiguo no elimina el guardado de otra cuenta', async () => {
  const p = preparar();
  let fallar!: () => void;
  const original = p.puente.guardar;
  let primera = true;
  p.puente.guardar = async (datos) => {
    if (primera) {
      primera = false;
      await new Promise<void>(
        (_resolve, reject) =>
          (fallar = () => reject(new Error('Fallo de prueba.')))
      );
    }
    await original(datos);
  };
  const viejo = firstValueFrom(p.auth.login('vieja', 'contraseña de prueba'));
  const viejoRechazado = assert.rejects(viejo);
  await new Promise((resolve) => setTimeout(resolve, 0));
  p.responder(() => of(respuesta(sesion('c'))));
  const nuevo = firstValueFrom(p.auth.login('nueva', 'contraseña de prueba'));
  fallar();
  await Promise.all([viejoRechazado, nuevo]);
  assert.equal(p.auth.obtenerAccessToken(), sesion('c').accessToken);
  assert.equal(JSON.parse(p.disco()!).refreshToken, token('c'));
});

test('un fallo temporal de renovación no cierra una sesión activa en memoria', async () => {
  const p = preparar();
  await firstValueFrom(p.auth.login('prueba', 'contraseña de prueba'));
  p.responder(() => throwError(() => errorHttp(503)));
  await assert.rejects(firstValueFrom(p.auth.renovarSesion()));
  assert.equal(p.auth.autenticado(), true);
  assert.ok(p.disco());
});


test('un rechazo de login explica las credenciales y el posible bloqueo, no una sesión vencida', () => {
  for (const error of [
    new HttpErrorResponse({ status: 401 }),
    new HttpErrorResponse({ status: 401, error: { error: 'Credenciales rechazadas.' } })
  ]) {
    const mensaje = mensajeErrorInicioSesion(error);
    assert.match(mensaje, /bloqueada/);
    assert.doesNotMatch(mensaje, /Su sesión terminó/);
  }
  assert.match(mensajeErrorInicioSesion(new HttpErrorResponse({
    status: 401, error: { error: 'Credenciales rechazadas.' }
  })), /Credenciales rechazadas/);
  assert.match(mensajeErrorApi(errorHttp(401), 'Alternativa'), /Su sesión terminó/);
});

test('el login distingue un rechazo de credenciales de conexión, permisos y límite de solicitudes', () => {
  assert.match(mensajeErrorInicioSesion(errorHttp(0)), /conectar con el servidor/);
  assert.match(mensajeErrorInicioSesion(errorHttp(403)), /permiso/);
  assert.match(mensajeErrorInicioSesion(errorHttp(429)), /demasiadas solicitudes/);
  assert.match(mensajeErrorInicioSesion(errorHttp(500)), /No pudimos ingresar/);
});

test('se puede ingresar de nuevo después de salir o de un intento rechazado', async () => {
  const p = preparar();
  await firstValueFrom(p.auth.login('prueba', 'contraseña de prueba'));
  await firstValueFrom(p.auth.cerrarSesion());
  assert.equal(p.auth.autenticado(), false);
  p.responder(() => throwError(() => errorHttp(401)));
  await assert.rejects(firstValueFrom(p.auth.login('prueba', 'incorrecta')));
  assert.equal(p.auth.autenticado(), false);
  p.responder(() => of(respuesta(sesion('c'))));
  await firstValueFrom(p.auth.login('prueba', 'contraseña de prueba'));
  assert.equal(p.auth.autenticado(), true);
  assert.equal(p.auth.obtenerAccessToken(), sesion('c').accessToken);
  assert.equal(JSON.parse(p.disco()!).refreshToken, token('c'));
});
