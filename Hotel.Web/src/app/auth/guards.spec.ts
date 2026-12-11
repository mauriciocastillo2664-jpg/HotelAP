import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, convertToParamMap, provideRouter } from '@angular/router';
import { AutenticacionService } from '../services/autenticacion.service';
import { autenticacionGuard, invitadoGuard } from './autenticacion.guard';
import { permisoGuard } from './permiso.guard';

describe('Guardas de acceso', () => {
  let autenticacion: jasmine.SpyObj<AutenticacionService>;
  let router: Router;

  function ruta(modulo: string): ActivatedRouteSnapshot {
    return { data: {}, paramMap: convertToParamMap({ modulo }) } as ActivatedRouteSnapshot;
  }

  const estado = { url: '/panel/usuarios' } as RouterStateSnapshot;

  beforeEach(() => {
    autenticacion = jasmine.createSpyObj<AutenticacionService>(
      'AutenticacionService', ['autenticado', 'tienePermiso', 'usuario']
    );
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AutenticacionService, useValue: autenticacion }
      ]
    });
    router = TestBed.inject(Router);
  });

  it('envía al login si no hay sesión al abrir una ruta protegida', () => {
    autenticacion.autenticado.and.returnValue(false);
    const resultado = TestBed.runInInjectionContext(() => autenticacionGuard(ruta('usuarios'), estado));
    expect(router.serializeUrl(resultado as UrlTree)).toBe('/login');
  });

  it('permite abrir el login cuando no hay sesión', () => {
    autenticacion.autenticado.and.returnValue(false);
    const resultado = TestBed.runInInjectionContext(() => invitadoGuard(ruta(''), estado));
    expect(resultado).toBeTrue();
  });

  it('evita cambiar de cuenta desde el login mientras existe una sesión', () => {
    autenticacion.autenticado.and.returnValue(true);
    const resultado = TestBed.runInInjectionContext(() => invitadoGuard(ruta(''), estado));
    expect(router.serializeUrl(resultado as UrlTree)).toBe('/inicio');
  });

  it('permite entrar al área principal cuando hay sesión', () => {
    autenticacion.autenticado.and.returnValue(true);
    const resultado = TestBed.runInInjectionContext(() => autenticacionGuard(ruta('usuarios'), estado));
    expect(resultado).toBeTrue();
  });

  it('impide abrir directamente una dirección sin el permiso correspondiente', () => {
    autenticacion.autenticado.and.returnValue(true);
    autenticacion.tienePermiso.and.returnValue(false);
    const resultado = TestBed.runInInjectionContext(() => permisoGuard(ruta('usuarios'), estado));
    expect(autenticacion.tienePermiso).toHaveBeenCalledWith('Usuarios.Gestionar');
    expect(router.serializeUrl(resultado as UrlTree)).toBe('/sin-acceso');
  });

  it('permite el módulo si la cuenta tiene su permiso', () => {
    autenticacion.autenticado.and.returnValue(true);
    autenticacion.tienePermiso.and.returnValue(true);
    const resultado = TestBed.runInInjectionContext(() => permisoGuard(ruta('usuarios'), estado));
    expect(resultado).toBeTrue();
  });

  it('rechaza módulos desconocidos aunque la cuenta tenga permisos', () => {
    autenticacion.autenticado.and.returnValue(true);
    autenticacion.tienePermiso.and.returnValue(true);
    const resultado = TestBed.runInInjectionContext(() => permisoGuard(ruta('modulo-inexistente'), estado));
    expect(router.serializeUrl(resultado as UrlTree)).toBe('/sin-acceso');
  });

  it('oculta las pantallas de huésped a cuentas sin cliente vinculado', () => {
    autenticacion.autenticado.and.returnValue(true);
    autenticacion.tienePermiso.and.returnValue(true);
    autenticacion.usuario.and.returnValue({ clienteId: null } as ReturnType<AutenticacionService['usuario']>);
    const resultado = TestBed.runInInjectionContext(() => permisoGuard(ruta('mis-reservaciones'), estado));
    expect(router.serializeUrl(resultado as UrlTree)).toBe('/sin-acceso');
  });

  it('permite las pantallas de huésped si la cuenta tiene cliente vinculado', () => {
    autenticacion.autenticado.and.returnValue(true);
    autenticacion.tienePermiso.and.returnValue(true);
    autenticacion.usuario.and.returnValue({ clienteId: 4 } as ReturnType<AutenticacionService['usuario']>);
    const resultado = TestBed.runInInjectionContext(() => permisoGuard(ruta('mis-pedidos'), estado));
    expect(resultado).toBeTrue();
  });

  it('envía al login al abrir un módulo con la sesión cerrada', () => {
    autenticacion.autenticado.and.returnValue(false);
    const resultado = TestBed.runInInjectionContext(() => permisoGuard(ruta('usuarios'), estado));
    expect(router.serializeUrl(resultado as UrlTree)).toBe('/login');
    expect(autenticacion.tienePermiso).not.toHaveBeenCalled();
  });
});
