import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { IEstadoHabitacion, IHabitacion } from '../../modelo/habitacion';
import { ITipoHabitacion } from '../../modelo/tipo-habitacion';
import { AutenticacionService } from '../../services/autenticacion.service';
import { HabitacionService } from '../../services/habitacion.service';
import { TipoHabitacionService } from '../../services/tipo-habitacion.service';
import { HabitacionesComponent } from './habitaciones.component';

describe('HabitacionesComponent', () => {
  let componente: HabitacionesComponent;
  let servicio: jasmine.SpyObj<HabitacionService>;
  let servicioTipos: jasmine.SpyObj<TipoHabitacionService>;

  const habitacion: IHabitacion = {
    id: 4, numero: 'A-201', piso: 2, tipoHabitacionId: 2, estadoHabitacionId: 1, activo: true, rowVersion: 'AAAAAAAAB9E='
  };
  const tipos: ITipoHabitacion[] = [
    { id: 2, nombre: 'Doble', descripcion: null, capacidadAdultos: 2, capacidadNinos: 1,
      precioBasePorNoche: 60000, personasIncluidas: 2, cargoPersonaAdicional: 10000, activo: true },
    { id: 7, nombre: 'Antigua', descripcion: null, capacidadAdultos: 2, capacidadNinos: 0,
      precioBasePorNoche: 30000, personasIncluidas: 2, cargoPersonaAdicional: 0, activo: false }
  ];
  const estados: IEstadoHabitacion[] = [
    { id: 1, nombre: 'Disponible', permiteReservar: true },
    { id: 2, nombre: 'Reservada', permiteReservar: true },
    { id: 3, nombre: 'Ocupada', permiteReservar: true },
    { id: 4, nombre: 'EnLimpieza', permiteReservar: true },
    { id: 5, nombre: 'EnMantenimiento', permiteReservar: false },
    { id: 6, nombre: 'Bloqueada', permiteReservar: false }
  ];

  function crear(permisos: string[]): void {
    servicio = jasmine.createSpyObj<HabitacionService>('HabitacionService', [
      'buscar', 'obtener', 'insertar', 'modificar', 'desactivar', 'listarAmenidades', 'asignarAmenidad',
      'quitarAmenidad', 'cambiarEstado', 'listarHistorial', 'listarEstados', 'listarCatalogoAmenidades'
    ]);
    servicioTipos = jasmine.createSpyObj<TipoHabitacionService>('TipoHabitacionService', ['listar']);
    servicio.buscar.and.returnValue(of([habitacion]));
    servicio.listarEstados.and.returnValue(of(estados));
    servicio.listarCatalogoAmenidades.and.returnValue(of([{ id: 1, nombre: 'Wifi' }, { id: 2, nombre: 'Aire acondicionado' }]));
    servicio.listarAmenidades.and.returnValue(of([{ id: 1, nombre: 'Wifi' }]));
    servicio.listarHistorial.and.returnValue(of([]));
    servicio.obtener.and.returnValue(of(habitacion));
    servicioTipos.listar.and.returnValue(of(tipos));
    const autenticacion = { tienePermiso: (permiso: string) => permisos.includes(permiso) };
    TestBed.configureTestingModule({
      providers: [
        { provide: HabitacionService, useValue: servicio },
        { provide: TipoHabitacionService, useValue: servicioTipos },
        { provide: AutenticacionService, useValue: autenticacion }
      ]
    });
    componente = TestBed.runInInjectionContext(() => new HabitacionesComponent());
    componente.ngOnInit();
  }

  it('carga habitaciones, tipos y estados, y muestra nombres legibles', () => {
    crear(['Habitaciones.Leer']);
    expect(componente.habitaciones).toEqual([habitacion]);
    expect(componente.nombreTipo(2)).toBe('Doble');
    expect(componente.nombreEstado(4)).toBe('En limpieza');
  });

  it('sin permiso de edición no consulta el catálogo de amenidades y deja el formulario en solo lectura', () => {
    crear(['Habitaciones.Leer']);
    expect(servicio.listarCatalogoAmenidades).not.toHaveBeenCalled();
    componente.seleccionar(habitacion);
    expect(componente.formulario.disabled).toBeTrue();
    expect(componente.catalogoAmenidades).toEqual([{ id: 1, nombre: 'Wifi' }]);
    expect(servicio.listarHistorial).not.toHaveBeenCalled();
  });

  it('al crear propone el primer tipo activo y no consulta catálogos de más', () => {
    crear(['Habitaciones.Editar']);
    expect(componente.catalogosListos).toBeTrue();
    componente.nuevaHabitacion();
    expect(componente.formulario.controls.tipoHabitacionId.value).toBe(2);
  });

  it('vuelve a consultar la habitación al seleccionarla para usar la versión más reciente', () => {
    crear(['Habitaciones.Editar']);
    servicio.obtener.and.returnValue(of({ ...habitacion, rowVersion: 'NUEVA' }));
    componente.seleccionar(habitacion);
    expect(servicio.obtener).toHaveBeenCalledOnceWith(4);
    expect(componente.seleccionado?.rowVersion).toBe('NUEVA');
  });

  it('ante un conflicto al editar bloquea el formulario hasta recargar', () => {
    crear(['Habitaciones.Editar']);
    servicio.modificar.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 409, error: { error: 'El registro cambió. Actualice los datos antes de modificarlo.' }
    })));
    componente.seleccionar(habitacion);
    componente.guardar();
    expect(componente.conflicto).toBeTrue();
    componente.guardar();
    expect(servicio.modificar).toHaveBeenCalledTimes(1);
    componente.seleccionar(habitacion);
    expect(componente.conflicto).toBeFalse();
  });

  it('crea la habitación con el número recortado', () => {
    crear(['Habitaciones.Editar']);
    servicio.insertar.and.returnValue(of({ ...habitacion, id: 9, numero: 'B-305' }));
    componente.nuevaHabitacion();
    componente.formulario.patchValue({ edificio: 'B', numero: ' 305 ', piso: 3, tipoHabitacionId: 2 });
    componente.guardar();
    expect(servicio.insertar).toHaveBeenCalledOnceWith(jasmine.objectContaining({ id: 0, numero: 'B-305', piso: 3, tipoHabitacionId: 2 }));
    expect(componente.habitaciones.length).toBe(2);
  });

  it('no deja crear una habitación en un edificio que ya tiene 50', () => {
    crear(['Habitaciones.Editar']);
    const llenas = Array.from({ length: 50 }, (_, indice) => ({ ...habitacion, id: 100 + indice, numero: `C-${indice + 1}` }));
    servicio.buscar.and.returnValue(of(llenas));
    componente.nuevaHabitacion();
    expect(componente.ocupacionEdificios['C']).toBe(50);
    expect(componente.edificioLleno('C')).toBeTrue();
    componente.formulario.patchValue({ edificio: 'C', numero: '99', piso: 1, tipoHabitacionId: 2 });
    componente.guardar();
    expect(servicio.insertar).not.toHaveBeenCalled();
    expect(componente.error).toContain('ya tiene 50');
  });

  it('al editar separa el edificio del número y no cuenta su propio edificio como lleno', () => {
    crear(['Habitaciones.Editar']);
    componente.seleccionar(habitacion);
    expect(componente.formulario.controls.edificio.value).toBe('A');
    expect(componente.formulario.controls.numero.value).toBe('201');
    componente.ocupacionEdificios = { A: 50 };
    expect(componente.edificioLleno('A')).toBeFalse();
  });

  it('filtra por edificio consultando el prefijo y muestra la capacidad del tipo', () => {
    crear(['Habitaciones.Leer']);
    componente.filtrarEdificio('B');
    expect(servicio.buscar).toHaveBeenCalledWith('B-', 1, 20);
    expect(componente.textoCapacidad(2)).toBe('2 adultos · 1 niño');
  });

  it('al modificar envía la versión de concurrencia recibida', () => {
    crear(['Habitaciones.Editar']);
    servicio.modificar.and.returnValue(of({ ...habitacion, piso: 3 }));
    componente.seleccionar(habitacion);
    componente.formulario.patchValue({ piso: 3 });
    componente.guardar();
    expect(servicio.modificar).toHaveBeenCalledOnceWith(jasmine.objectContaining({ id: 4, piso: 3, rowVersion: 'AAAAAAAAB9E=' }));
  });

  it('asigna y quita amenidades', () => {
    crear(['Habitaciones.Editar']);
    servicio.asignarAmenidad.and.returnValue(of(true));
    servicio.quitarAmenidad.and.returnValue(of(true));
    componente.seleccionar(habitacion);
    expect(componente.amenidadesAsignadas.has(1)).toBeTrue();
    componente.alternarAmenidad({ id: 2, nombre: 'Aire acondicionado' });
    expect(servicio.asignarAmenidad).toHaveBeenCalledOnceWith(4, 2);
    expect(componente.amenidadesAsignadas.has(2)).toBeTrue();
    componente.alternarAmenidad({ id: 1, nombre: 'Wifi' });
    expect(servicio.quitarAmenidad).toHaveBeenCalledOnceWith(4, 1);
    expect(componente.amenidadesAsignadas.has(1)).toBeFalse();
  });

  it('solo permite estados manuales distintos del actual', () => {
    crear(['Habitaciones.CambiarEstado']);
    componente.seleccionar(habitacion);
    expect(componente.estadosAsignables.map(estado => estado.id)).toEqual([4, 5, 6]);
  });

  it('exige motivo, porque la API lo pide en todo cambio de estado, y no llama al servidor sin él', () => {
    crear(['Habitaciones.CambiarEstado']);
    componente.seleccionar(habitacion);
    componente.formularioEstado.patchValue({ estadoId: 5, motivo: '  ' });
    componente.cambiarEstado();
    componente.formularioEstado.patchValue({ estadoId: 4, motivo: '' });
    componente.cambiarEstado();
    expect(servicio.cambiarEstado).not.toHaveBeenCalled();
    expect(componente.error).toContain('motivo');
  });

  it('cambia el estado, recarga la habitación y el historial', () => {
    crear(['Habitaciones.CambiarEstado']);
    servicio.cambiarEstado.and.returnValue(of(true));
    componente.seleccionar(habitacion);
    servicio.obtener.and.returnValue(of({ ...habitacion, estadoHabitacionId: 5 }));
    componente.formularioEstado.patchValue({ estadoId: 5, motivo: ' Fuga en el baño ' });
    componente.cambiarEstado();
    expect(servicio.cambiarEstado).toHaveBeenCalledOnceWith(4, 5, 'Fuga en el baño');
    expect(componente.habitaciones[0].estadoHabitacionId).toBe(5);
    expect(servicio.listarHistorial).toHaveBeenCalledTimes(2);
    expect(componente.mensaje).toContain('en mantenimiento');
  });

  it('desactiva solo después de confirmar y muestra el error de reservaciones vigentes', () => {
    crear(['Habitaciones.Editar']);
    servicio.desactivar.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 409, error: { error: 'La habitación tiene reservaciones vigentes.' }
    })));
    componente.prepararActivo(habitacion);
    expect(servicio.desactivar).not.toHaveBeenCalled();
    componente.confirmarActivo();
    expect(servicio.desactivar).toHaveBeenCalledOnceWith(4);
    expect(componente.error).toContain('reservaciones vigentes');
    expect(componente.accion).toBeNull();
  });

  it('filtra por estado sin volver a consultar al servidor', () => {
    crear(['Habitaciones.Leer']);
    componente.filtroEstado = 5;
    expect(componente.habitacionesVisibles).toEqual([]);
    expect(servicio.buscar).toHaveBeenCalledTimes(1);
  });
});
