import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { IAuditoria } from '../../modelo/administracion';
import { IUsuario } from '../../modelo/usuario';
import { AdministracionService } from '../../services/administracion.service';
import { AutenticacionService } from '../../services/autenticacion.service';
import { UsuarioService } from '../../services/usuario.service';
import { AuditoriaComponent } from './auditoria.component';

describe('AuditoriaComponent', () => {
  let componente: AuditoriaComponent;
  let servicio: jasmine.SpyObj<AdministracionService>;
  let usuarios: jasmine.SpyObj<UsuarioService>;

  const registro = (id: number, accion: string, entidad: string, resultado: string, fechaUtc: string, usuarioId: number | null = 1): IAuditoria => ({
    id, usuarioId, accion, entidad, entidadId: id * 10, resultado, fechaUtc
  });

  function crear(permisos = ['Auditoria.Ver', 'Usuarios.Gestionar', 'Reservaciones.Leer']): void {
    servicio = jasmine.createSpyObj<AdministracionService>('AdministracionService', ['listarAuditoria']);
    servicio.listarAuditoria.and.returnValue(of([
      registro(1, 'CrearReservacion', 'Reservacion', 'Exito', '2026-12-01T15:00:00'),
      registro(2, 'CambiarEstadoHabitacion', 'Habitacion', 'Exito', '2026-12-02T15:00:00', 2),
      registro(3, 'CheckIn', 'Reservacion', 'Denegado', '2026-12-03T15:00:00', 2),
      registro(4, 'Desconocida', 'Sistema', 'Fallido', '2026-12-04T15:00:00', null)
    ]));
    usuarios = jasmine.createSpyObj<UsuarioService>('UsuarioService', ['listar']);
    usuarios.listar.and.returnValue(of([{ id: 1, nombres: 'Ana', apellidos: 'Mora', nombreUsuario: 'admin' } as IUsuario]));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AdministracionService, useValue: servicio },
        { provide: UsuarioService, useValue: usuarios },
        { provide: AutenticacionService, useValue: { tienePermiso: (permiso: string) => permisos.includes(permiso) } }
      ]
    });
    componente = TestBed.runInInjectionContext(() => new AuditoriaComponent());
    componente.ngOnInit();
  }

  it('muestra del más reciente al más antiguo con textos legibles', () => {
    crear();
    expect(componente.registrosPagina.map(r => r.id)).toEqual([4, 3, 2, 1]);
    expect(componente.registros[1].accionTexto).toBe('Registró una entrada (check-in)');
    expect(componente.registros[0].accionTexto).toBe('Desconocida');
    expect(componente.nombreUsuario(1)).toBe('Ana Mora (admin)');
    expect(componente.nombreUsuario(2)).toBe('Usuario #2');
    expect(componente.nombreUsuario(null)).toBe('Sistema');
  });

  it('cuenta y filtra por resultado', () => {
    crear();
    expect(componente.contar('todos')).toBe(4);
    expect(componente.contar('Denegado')).toBe(1);
    componente.filtrarResultado('Fallido');
    expect(componente.filtrados.map(r => r.id)).toEqual([4]);
    expect(componente.hayFiltros).toBeTrue();
    componente.limpiarFiltros();
    expect(componente.filtrados.length).toBe(4);
  });

  it('filtra por texto, entidad, usuario y fechas', () => {
    crear();
    componente.filtros.patchValue({ texto: 'habitacion' });
    expect(componente.filtrados.map(r => r.id)).toEqual([2]);
    componente.filtros.patchValue({ texto: '', entidad: 'Reservacion' });
    expect(componente.filtrados.map(r => r.id)).toEqual([3, 1]);
    componente.filtros.patchValue({ entidad: '', usuarioId: '2' });
    expect(componente.filtrados.map(r => r.id)).toEqual([3, 2]);
    componente.filtros.patchValue({ usuarioId: '', desde: componente.registros[2].dia, hasta: componente.registros[1].dia });
    expect(componente.filtrados.map(r => r.id)).toEqual([3, 2]);
    expect(componente.entidades.map(e => e.nombre)).toEqual(['Habitación', 'Reservación', 'Sistema']);
  });

  it('enlaza a la pantalla del registro solo con permiso', () => {
    crear();
    expect(componente.enlace(componente.registros[1])?.ruta).toBe('/modulos/reservaciones');
    expect(componente.enlace(componente.registros[2])).toBeNull();
  });

  it('sin permiso de usuarios no consulta nombres', () => {
    crear(['Auditoria.Ver']);
    expect(usuarios.listar).not.toHaveBeenCalled();
    expect(componente.nombreUsuario(1)).toBe('Usuario #1');
  });

  it('muestra el error de carga', () => {
    crear();
    servicio.listarAuditoria.and.returnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    componente.cargar();
    expect(componente.errorLista).toContain('No se pudo conectar');
  });
});
