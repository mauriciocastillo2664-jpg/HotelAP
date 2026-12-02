import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Subject, of } from 'rxjs';
import { IPermiso, IRol } from '../../modelo/rol';
import { AutenticacionService } from '../../services/autenticacion.service';
import { RolService } from '../../services/rol.service';
import { RolesComponent } from './roles.component';

describe('RolesComponent', () => {
  let servicio: jasmine.SpyObj<RolService>;
  let autenticacion: jasmine.SpyObj<AutenticacionService>;
  const permiso: IPermiso = { id: 9, codigo: 'Pedidos.Gestionar', descripcion: null };

  beforeEach(() => {
    servicio = jasmine.createSpyObj<RolService>('RolService', [
      'listarTodosRoles', 'listarTodosPermisos', 'obtenerRol', 'asignarPermiso', 'quitarPermiso'
    ]);
    const rol: IRol = { id: 4, nombre: 'PersonalCocina', descripcion: null, permisos: [] };
    servicio.listarTodosRoles.and.returnValue(of([rol]));
    servicio.listarTodosPermisos.and.returnValue(of([permiso]));
    servicio.obtenerRol.and.returnValue(of(rol));
    servicio.asignarPermiso.and.returnValue(of(true));
    servicio.quitarPermiso.and.returnValue(of(true));
    autenticacion = jasmine.createSpyObj<AutenticacionService>('AutenticacionService', ['usuario', 'finalizarSesion']);
    autenticacion.usuario.and.returnValue({
      id: 1,
      nombreUsuario: 'admin',
      email: 'admin@example.test',
      nombres: 'Prueba',
      apellidos: 'Prueba',
      clienteId: null,
      roles: ['Admin'],
      permisos: ['Usuarios.Gestionar']
    });
    TestBed.configureTestingModule({
      imports: [RolesComponent],
      providers: [
        { provide: RolService, useValue: servicio },
        { provide: AutenticacionService, useValue: autenticacion }
      ]
    });
  });

  it('espera confirmación antes de asignar un permiso y permite cancelar', () => {
    const componente = TestBed.createComponent(RolesComponent).componentInstance;
    componente.seleccionarRol(componente.roles[0]);
    componente.prepararCambio(permiso);
    expect(servicio.asignarPermiso).not.toHaveBeenCalled();
    componente.cancelarCambio();
    expect(componente.cambioPendiente).toBeNull();
    expect(componente.tienePermiso(permiso.id)).toBeFalse();
  });

  it('no marca un permiso como asignado antes de que el servidor confirme', () => {
    const resultado = new Subject<boolean>();
    servicio.asignarPermiso.and.returnValue(resultado);
    const componente = TestBed.createComponent(RolesComponent).componentInstance;
    componente.seleccionarRol(componente.roles[0]);
    componente.prepararCambio(permiso);
    componente.confirmarCambio();
    expect(componente.tienePermiso(permiso.id)).toBeFalse();
    expect(componente.guardando).toBeTrue();
    resultado.next(true);
    resultado.complete();
    expect(componente.tienePermiso(permiso.id)).toBeTrue();
    expect(componente.guardando).toBeFalse();
  });

  it('exige una nueva sesión cuando se modifica un rol de la propia cuenta', () => {
    const componente = TestBed.createComponent(RolesComponent).componentInstance;
    componente.roles[0].nombre = 'Admin';
    componente.seleccionarRol(componente.roles[0]);
    componente.prepararCambio(permiso);
    componente.confirmarCambio();
    expect(componente.requiereReingreso).toBeTrue();
    expect(autenticacion.finalizarSesion).toHaveBeenCalledWith(false);
    componente.prepararCambio(permiso);
    expect(componente.cambioPendiente).toBeNull();
    componente.volverAIngresar();
    expect(autenticacion.finalizarSesion).toHaveBeenCalled();
  });

  it('conserva los permisos actuales si el servidor rechaza el cambio por conflicto', () => {
    const resultado = new Subject<boolean>();
    servicio.asignarPermiso.and.returnValue(resultado);
    const componente = TestBed.createComponent(RolesComponent).componentInstance;
    componente.seleccionarRol(componente.roles[0]);
    componente.prepararCambio(permiso);
    componente.confirmarCambio();
    resultado.error(new HttpErrorResponse({
      status: 409,
      error: { error: 'Debe conservarse un administrador activo.' }
    }));
    expect(componente.tienePermiso(permiso.id)).toBeFalse();
    expect(componente.guardando).toBeFalse();
    expect(componente.errorDetalle).toContain('Debe conservarse un administrador activo.');
    expect(componente.requiereReingreso).toBeFalse();
  });
});
