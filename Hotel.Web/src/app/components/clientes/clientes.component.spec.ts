import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { ICliente } from '../../modelo/cliente';
import { AutenticacionService } from '../../services/autenticacion.service';
import { ClienteService } from '../../services/cliente.service';
import { UsuarioService } from '../../services/usuario.service';
import { ClientesComponent } from './clientes.component';

describe('ClientesComponent', () => {
  let componente: ClientesComponent;
  let clientes: jasmine.SpyObj<ClienteService>;
  let usuarios: jasmine.SpyObj<UsuarioService>;
  const cliente: ICliente = {
    id: 7, tipoIdentificacionId: 1, numeroIdentificacion: '1-0101-0101', nombres: 'Ana', apellidos: 'Mora',
    nacionalidad: 'Costarricense', email: 'ana@correo.com', telefono: '8888-0000', fechaNacimiento: '1990-04-12',
    preferencias: 'Piso alto', descuentoId: 3, estadoUsuarioId: 1, fechaRegistro: '2026-01-01T00:00:00',
    rowVersion: 'AAAAAAAAB9E='
  };

  function crear(permisos: string[]): void {
    clientes = jasmine.createSpyObj<ClienteService>('ClienteService', ['listar', 'buscar', 'obtener', 'insertar', 'modificar']);
    usuarios = jasmine.createSpyObj<UsuarioService>('UsuarioService', ['listarTiposIdentificacion']);
    clientes.listar.and.returnValue(of([cliente]));
    clientes.buscar.and.returnValue(of([]));
    usuarios.listarTiposIdentificacion.and.returnValue(of([{ id: 1, nombre: 'Cédula', formato: null, activo: true }]));
    const autenticacion = { tienePermiso: (permiso: string) => permisos.includes(permiso) };
    TestBed.configureTestingModule({
      providers: [
        { provide: ClienteService, useValue: clientes },
        { provide: UsuarioService, useValue: usuarios },
        { provide: AutenticacionService, useValue: autenticacion }
      ]
    });
    componente = TestBed.runInInjectionContext(() => new ClientesComponent());
    componente.ngOnInit();
  }

  it('carga los tipos de identificación y la primera página al iniciar', () => {
    crear(['Clientes.Leer']);
    expect(componente.tiposListos).toBeTrue();
    expect(clientes.listar).toHaveBeenCalledOnceWith(1, 20);
    expect(componente.clientes).toEqual([cliente]);
  });

  it('busca con el texto sin espacios y vuelve al listado al limpiar', () => {
    crear(['Clientes.Leer']);
    componente.busqueda.setValue({ texto: '  Mora  ' });
    componente.buscar();
    expect(clientes.buscar).toHaveBeenCalledOnceWith('Mora', 1, 20);
    componente.limpiarBusqueda();
    expect(clientes.listar).toHaveBeenCalledTimes(2);
    expect(componente.textoActual).toBe('');
  });

  it('sin permiso de edición muestra el cliente en modo consulta y no guarda', () => {
    crear(['Clientes.Leer']);
    clientes.obtener.and.returnValue(of(cliente));
    componente.nuevoCliente();
    expect(componente.editorAbierto).toBeFalse();
    componente.seleccionar(cliente);
    expect(componente.formulario.disabled).toBeTrue();
    componente.guardar();
    expect(clientes.modificar).not.toHaveBeenCalled();
  });

  it('no registra un cliente con datos obligatorios vacíos', () => {
    crear(['Clientes.Leer', 'Clientes.Editar']);
    componente.nuevoCliente();
    componente.guardar();
    expect(clientes.insertar).not.toHaveBeenCalled();
    expect(componente.error).toContain('Revise');
  });

  it('rechaza una fecha de nacimiento en el futuro', () => {
    crear(['Clientes.Leer', 'Clientes.Editar']);
    componente.nuevoCliente();
    componente.formulario.controls.fechaNacimiento.setValue('2999-01-01');
    expect(componente.formulario.controls.fechaNacimiento.hasError('fechaFutura')).toBeTrue();
  });

  it('registra un cliente nuevo con los textos recortados y los opcionales vacíos como null', () => {
    crear(['Clientes.Leer', 'Clientes.Editar']);
    clientes.insertar.and.returnValue(of({ ...cliente, id: 8 }));
    componente.nuevoCliente();
    componente.formulario.patchValue({
      numeroIdentificacion: ' 2-0202-0202 ', nombres: ' Luis ', apellidos: ' Soto ', email: 'luis@correo.com'
    });
    componente.guardar();
    expect(clientes.insertar).toHaveBeenCalledOnceWith(jasmine.objectContaining({
      id: 0, tipoIdentificacionId: 1, numeroIdentificacion: '2-0202-0202', nombres: 'Luis', apellidos: 'Soto',
      email: 'luis@correo.com', telefono: null, nacionalidad: null, fechaNacimiento: null, preferencias: null,
      descuentoId: null
    }));
    expect(componente.mensaje).toContain('registró');
    // al guardar se cierra la ventana y el aviso queda en la pantalla
    expect(componente.editorAbierto).toBeFalse();
  });

  it('al editar consulta la versión actual y conserva el descuento y la RowVersion', () => {
    crear(['Clientes.Leer', 'Clientes.Editar']);
    clientes.obtener.and.returnValue(of(cliente));
    clientes.modificar.and.returnValue(of(cliente));
    componente.seleccionar(cliente);
    expect(clientes.obtener).toHaveBeenCalledOnceWith(7);
    componente.formulario.controls.telefono.setValue('8888-1111');
    componente.guardar();
    expect(clientes.modificar).toHaveBeenCalledOnceWith(jasmine.objectContaining({
      id: 7, telefono: '8888-1111', descuentoId: 3, rowVersion: 'AAAAAAAAB9E='
    }));
  });

  it('ante un conflicto pide recargar y no permite reintentar sin revisar', () => {
    crear(['Clientes.Leer', 'Clientes.Editar']);
    clientes.obtener.and.returnValue(of(cliente));
    clientes.modificar.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 409, error: { error: 'El registro cambió. Actualice los datos antes de modificarlo.' }
    })));
    componente.seleccionar(cliente);
    componente.guardar();
    expect(componente.conflicto).toBeTrue();
    expect(componente.error).toContain('El registro cambió');
    componente.guardar();
    expect(clientes.modificar).toHaveBeenCalledTimes(1);
  });
});
