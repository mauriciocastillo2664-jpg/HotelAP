import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { IUsuario } from '../../modelo/usuario';
import { AutenticacionService } from '../../services/autenticacion.service';
import { RolService } from '../../services/rol.service';
import { InvitacionService } from '../../services/invitacion.service';
import { UsuarioService } from '../../services/usuario.service';
import { UsuariosComponent } from './usuarios.component';

describe('UsuariosComponent', () => {
  let componente: UsuariosComponent;
  let usuarios: jasmine.SpyObj<UsuarioService>;
  let invitaciones: jasmine.SpyObj<InvitacionService>;

  function cuenta(): IUsuario {
    return {
      id: 5,
      tipoIdentificacionId: 1,
      numeroIdentificacion: '123456789',
      nombreUsuario: 'cocina',
      email: 'cocina@example.test',
      nombres: 'Cuenta',
      apellidos: 'Cocina',
      telefono: null,
      estadoUsuarioId: 1,
      intentosFallidos: 0,
      ultimoAcceso: null,
      clienteId: null,
      fechaCreacion: '2026-12-01T12:00:00Z',
      rowVersion: 'AAAAAAAAAAE=',
      clienteRowVersion: null,
      roles: []
    };
  }

  beforeEach(() => {
    usuarios = jasmine.createSpyObj<UsuarioService>('UsuarioService', [
      'listar', 'obtener', 'insertar', 'modificar', 'cambiarEstado', 'asignarRol', 'quitarRol',
      'listarTiposIdentificacion', 'listarEstados'
    ]);
    usuarios.listar.and.returnValue(of([cuenta()]));
    usuarios.obtener.and.returnValue(of(cuenta()));
    usuarios.listarTiposIdentificacion.and.returnValue(of([{ id: 1, nombre: 'Cédula', formato: null, activo: true }]));
    usuarios.listarEstados.and.returnValue(of([{ id: 1, nombre: 'Activo', descripcion: null, permiteAcceso: true }]));
    const roles = jasmine.createSpyObj<RolService>('RolService', ['listarTodosRoles']);
    roles.listarTodosRoles.and.returnValue(of([{ id: 3, nombre: 'PersonalCocina', descripcion: null }]));
    const autenticacion = {
      usuario: () => ({ id: 1 }),
      finalizarSesion: jasmine.createSpy('finalizarSesion')
    };
    invitaciones = jasmine.createSpyObj<InvitacionService>('InvitacionService', ['reenviar']);
    TestBed.configureTestingModule({
      providers: [
        { provide: UsuarioService, useValue: usuarios },
        { provide: InvitacionService, useValue: invitaciones },
        { provide: RolService, useValue: roles },
        { provide: AutenticacionService, useValue: autenticacion }
      ]
    });
    componente = TestBed.runInInjectionContext(() => new UsuariosComponent());
    componente.ngOnInit();
  });

  it('crea la cuenta activa sin contraseña y avisa que se use "¿Olvidó su contraseña?"', () => {
    usuarios.insertar.and.returnValue(of({ ...cuenta(), invitacionPendiente: false }));
    componente.nuevaCuenta();
    componente.formulario.patchValue({
      numeroIdentificacion: '123456789',
      nombreUsuario: 'cocina',
      email: 'cocina@example.test',
      nombres: 'Cuenta',
      apellidos: 'Cocina'
    });
    componente.guardar();
    const datos = usuarios.insertar.calls.mostRecent().args[0];
    expect(datos.enviarInvitacion).toBeFalse();
    expect('contrasena' in datos).toBeFalse();
    expect(componente.invitacionPendiente).toBeFalse();
    expect(componente.mensaje).toContain('¿Olvidó su contraseña?');
  });

  it('exige guardar cambios antes de preparar el reenvío', () => {
    usuarios.obtener.and.returnValue(of({ ...cuenta(), invitacionPendiente: true }));
    componente.seleccionar(cuenta());
    componente.formulario.markAsDirty();
    componente.prepararReenvio();
    expect(componente.accion).toBeNull();
    expect(invitaciones.reenviar).not.toHaveBeenCalled();
    expect(componente.error).toContain('Guarde los cambios');
  });

  it('reenvía una invitación solo después de confirmar y conserva el error del servidor', () => {
    usuarios.obtener.and.returnValue(of({ ...cuenta(), invitacionPendiente: true }));
    componente.seleccionar(cuenta());
    componente.prepararReenvio();
    expect(invitaciones.reenviar).not.toHaveBeenCalled();
    invitaciones.reenviar.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 503, error: { error: 'Falta configurar el servicio de invitaciones.' }
    })));
    componente.confirmarAccion();
    expect(invitaciones.reenviar).toHaveBeenCalledOnceWith(5);
    expect(componente.error).toContain('Falta configurar');
    expect(componente.mensaje).toBe('');
  });

  it('no ofrece activar manualmente una cuenta pendiente', () => {
    usuarios.obtener.and.returnValue(of({ ...cuenta(), invitacionPendiente: true }));
    componente.seleccionar(cuenta());
    componente.prepararEstado({ id: 1, nombre: 'Activo', descripcion: null, permiteAcceso: true });
    expect(componente.accion).toBeNull();
    componente.prepararEstado({ id: 5, nombre: 'PendienteVerificacion', descripcion: null, permiteAcceso: false });
    expect(componente.accion).toBeNull();
  });

  it('consulta el detalle antes de editar y no manda una nueva contraseña', () => {
    componente.seleccionar(cuenta());
    expect(usuarios.obtener).toHaveBeenCalledWith(5);
    expect(componente.formulario.controls.clienteId.disabled).toBeTrue();
    usuarios.modificar.and.returnValue(of(cuenta()));
    componente.guardar();
    const datos = usuarios.modificar.calls.mostRecent().args[1];
    expect(datos.rowVersion).toBe('AAAAAAAAAAE=');
    expect('contrasena' in datos).toBeFalse();
  });

  it('conserva cambios sin guardar y exige recargar después de un conflicto', () => {
    componente.seleccionar(cuenta());
    componente.formulario.controls.nombres.setValue('Nombre cambiado');
    usuarios.modificar.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 409, error: { error: 'La cuenta cambió.' }
    })));
    componente.guardar();
    expect(componente.conflicto).toBeTrue();
    expect(componente.formulario.controls.nombres.value).toBe('Nombre cambiado');
    componente.guardar();
    expect(usuarios.modificar).toHaveBeenCalledTimes(1);
  });

  it('no cambia roles antes de confirmar y vuelve a consultar las versiones después', () => {
    componente.seleccionar(cuenta());
    usuarios.asignarRol.and.returnValue(of(true));
    const actualizada = { ...cuenta(), rowVersion: 'AAAAAAAAAAI=', roles: [{ id: 3, nombre: 'PersonalCocina', descripcion: null }] };
    usuarios.obtener.and.returnValue(of(actualizada));
    componente.prepararRol({ id: 3, nombre: 'PersonalCocina', descripcion: null }, false);
    expect(usuarios.asignarRol).not.toHaveBeenCalled();
    componente.confirmarAccion();
    expect(usuarios.asignarRol).toHaveBeenCalledOnceWith(5, 3);
    expect(componente.seleccionado?.rowVersion).toBe('AAAAAAAAAAI=');
    expect(componente.tieneRol(3)).toBeTrue();
  });
});
