import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError, TimeoutError } from 'rxjs';
import { ICliente } from '../../modelo/cliente';
import { IHabitacionDisponible, IReservacion, fechaIso, sumarDias } from '../../modelo/reservacion';
import { ITipoHabitacion } from '../../modelo/tipo-habitacion';
import { AutenticacionService } from '../../services/autenticacion.service';
import { ClienteService } from '../../services/cliente.service';
import { ReservacionService } from '../../services/reservacion.service';
import { TipoHabitacionService } from '../../services/tipo-habitacion.service';
import { UsuarioService } from '../../services/usuario.service';
import { CrearReservacionComponent } from './crear-reservacion.component';

describe('CrearReservacionComponent', () => {
  let componente: CrearReservacionComponent;
  let servicio: jasmine.SpyObj<ReservacionService>;
  let clientes: jasmine.SpyObj<ClienteService>;

  const hoy = fechaIso(new Date());
  const tipos: ITipoHabitacion[] = [
    { id: 2, nombre: 'Doble', descripcion: null, capacidadAdultos: 2, capacidadNinos: 1,
      precioBasePorNoche: 60000, personasIncluidas: 2, cargoPersonaAdicional: 10000, activo: true },
    { id: 1, nombre: 'Sencilla', descripcion: null, capacidadAdultos: 1, capacidadNinos: 0,
      precioBasePorNoche: 40000, personasIncluidas: 1, cargoPersonaAdicional: 0, activo: true },
    { id: 7, nombre: 'Antigua', descripcion: null, capacidadAdultos: 2, capacidadNinos: 0,
      precioBasePorNoche: 30000, personasIncluidas: 2, cargoPersonaAdicional: 0, activo: false }
  ];
  const disponible: IHabitacionDisponible = {
    id: 4, numero: '201', piso: 2, tipo: 'Doble', precioBasePorNoche: 60000, noches: 1,
    costoSinImpuestos: 60000, amenidades: 'Wifi, Aire acondicionado', fotoPrincipal: null
  };
  const activo = { id: 8, nombres: 'Ana', apellidos: 'Mora', email: 'ana@correo.com', numeroIdentificacion: '1-1111-1111', estadoUsuarioId: 1 } as ICliente;
  const bloqueado = { ...activo, id: 9, nombres: 'Luis', estadoUsuarioId: 3 } as ICliente;
  const creada = {
    id: 12, codigo: 'HOT-2026-12-00012', clienteId: 8, fechaInicio: hoy, fechaFin: sumarDias(hoy, 1), total: 69600, anticipoRequerido: 20880
  } as IReservacion;

  function crear(permisos = ['Reservaciones.Crear', 'Reservaciones.Leer', 'Clientes.Leer']): void {
    servicio = jasmine.createSpyObj<ReservacionService>('ReservacionService', ['buscarDisponibilidad', 'crear', 'tarifasTodoIncluido', 'cotizar']);
    servicio.cotizar.and.callFake(datos => {
      const hospedaje = 60000;
      const todoIncluido = datos.todoIncluido ? 175000 : 0;
      const impuestos = (hospedaje + todoIncluido) * 0.16;
      const total = hospedaje + todoIncluido + impuestos;
      return of({
        hospedaje, todoIncluido, descuento: 0, porcentajeIva: 16, porcentajeAnticipo: 30,
        impuestos, total, anticipo: total * 0.3, saldo: total * 0.7
      });
    });
    servicio.tarifasTodoIncluido.and.returnValue(of({ adulto: 35000, nino: 17500 }));
    clientes = jasmine.createSpyObj<ClienteService>('ClienteService', ['buscar']);
    const tiposServicio = jasmine.createSpyObj<TipoHabitacionService>('TipoHabitacionService', ['listar']);
    const usuarios = jasmine.createSpyObj<UsuarioService>('UsuarioService', ['listarEstados']);
    tiposServicio.listar.and.returnValue(of(tipos));
    usuarios.listarEstados.and.returnValue(of([
      { id: 1, nombre: 'Activo', descripcion: null, permiteAcceso: true },
      { id: 3, nombre: 'Bloqueado', descripcion: null, permiteAcceso: false }
    ]));
    servicio.buscarDisponibilidad.and.returnValue(of([disponible]));
    clientes.buscar.and.returnValue(of([activo, bloqueado]));
    const autenticacion = { tienePermiso: (permiso: string) => permisos.includes(permiso) };
    TestBed.configureTestingModule({
      providers: [
        { provide: ReservacionService, useValue: servicio },
        { provide: ClienteService, useValue: clientes },
        { provide: TipoHabitacionService, useValue: tiposServicio },
        { provide: UsuarioService, useValue: usuarios },
        { provide: AutenticacionService, useValue: autenticacion }
      ]
    });
    componente = TestBed.runInInjectionContext(() => new CrearReservacionComponent());
    componente.ngOnInit();
  }

  it('usa las fotos locales de recepción bajo la ruta base de Hotel.Web', () => {
    crear();
    const doble = { ...disponible, tipo: 'Doble Estándar' };
    expect(componente.foto(doble)).toBe('assets/habitaciones/doble.jpg');
    expect(componente.foto({ ...doble, fotoPrincipal: '/assets/habitaciones/referenciales/doble.png' }))
      .toBe('assets/habitaciones/doble.jpg');
    expect(componente.foto({ ...doble, fotoPrincipal: '/assets/habitaciones/doble-2.jpg' }))
      .toBe('assets/habitaciones/doble-2.jpg');
  });

  function prepararSeleccion(): void {
    componente.buscarDisponibilidad();
    componente.elegirHabitacion(disponible);
    componente.formularioCliente.controls.texto.setValue('ana');
    componente.buscarClientes();
    componente.elegirCliente(activo);
  }

  it('cotiza juntas dos habitaciones sin duplicar la primera y recalcula al quitarla', () => {
    crear();
    componente.formularioBusqueda.patchValue({ cantidadAdultos: 2, cantidadNinos: 1 });
    prepararSeleccion();
    componente.cambiarModalidad(true);
    componente.elegirHabitacion({ ...disponible, id: 5, numero: '202' });
    expect(servicio.cotizar.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({
      habitacionId: 4, habitacionesAdicionales: [5], cantidadAdultos: 4, cantidadNinos: 2
    }));
    componente.elegirHabitacion(disponible);
    const datos = servicio.cotizar.calls.mostRecent().args[0];
    expect(datos.habitacionId).toBe(5);
    expect(datos.habitacionesAdicionales).toBeUndefined();
    expect(datos.cantidadAdultos).toBe(2);
    expect(datos.cantidadNinos).toBe(1);
  });

  it('incluye adultos, niños y noches al estimar el plan y lo envía al reservar', () => {
    crear();
    componente.formularioBusqueda.patchValue({ cantidadAdultos: 2, cantidadNinos: 1, fechaFin: sumarDias(hoy, 2) });
    componente.buscarDisponibilidad();
    componente.elegirHabitacion(disponible);
    componente.elegirCliente(activo);
    componente.formularioDatos.controls.todoIncluido.setValue(true);
    expect(componente.cotizacion?.todoIncluido).toBe(175000);
    expect(componente.cotizacion?.impuestos).toBe(37600);
    servicio.crear.and.returnValue(of(creada));
    componente.confirmar();
    expect(servicio.crear).toHaveBeenCalledWith(jasmine.objectContaining({
      todoIncluido: true, tarifaAdultoEsperada: 35000, tarifaNinoEsperada: 17500
    }));
  });

  it('propone hoy y mañana, y lista solo tipos activos del más económico al más caro', () => {
    crear();
    expect(componente.formularioBusqueda.controls.fechaInicio.value).toBe(hoy);
    expect(componente.noches).toBe(1);
    expect(componente.tipos.map(tipo => tipo.id)).toEqual([1, 2]);
  });

  it('valida fechas pasadas, invertidas y el máximo de noches sin consultar la API', () => {
    crear();
    componente.formularioBusqueda.patchValue({ fechaInicio: sumarDias(hoy, -1) });
    componente.buscarDisponibilidad();
    expect(componente.fechaInicioInvalida).toBeTrue();
    componente.formularioBusqueda.patchValue({ fechaInicio: sumarDias(hoy, 3), fechaFin: sumarDias(hoy, 2) });
    componente.buscarDisponibilidad();
    expect(componente.fechaFinInvalida).toBeTrue();
    componente.formularioBusqueda.patchValue({ fechaInicio: hoy, fechaFin: sumarDias(hoy, 31) });
    componente.buscarDisponibilidad();
    expect(componente.formularioBusqueda.hasError('demasiadasNoches')).toBeTrue();
    expect(servicio.buscarDisponibilidad).not.toHaveBeenCalled();
  });

  it('impide confirmar mientras cambia el descuento o no hay cotización', () => {
    crear();
    prepararSeleccion();
    componente.formularioDatos.controls.codigoDescuento.setValue('NUEVO');
    expect(componente.cotizacion).toBeNull();
    componente.confirmar();
    expect(servicio.crear).not.toHaveBeenCalled();
    componente.actualizarPrecio();
    expect(servicio.cotizar.calls.mostRecent().args[0].codigoDescuento).toBe('NUEVO');
  });

  it('normaliza espacios al buscar un nombre y apellidos', () => {
    crear();
    componente.formularioCliente.controls.texto.setValue('  Ana   María  Mora López  ');
    componente.buscarClientes();
    expect(clientes.buscar).toHaveBeenCalledWith('Ana María Mora López', 1, 10);
  });

  it('actualiza inmediatamente al borrar el código sin esperar al temporizador', () => {
    crear();
    prepararSeleccion();
    servicio.cotizar.calls.reset();
    componente.formularioDatos.controls.codigoDescuento.setValue('BIENVENIDA');
    expect(componente.cotizacion).toBeNull();
    componente.formularioDatos.controls.codigoDescuento.setValue('');
    expect(servicio.cotizar).toHaveBeenCalledTimes(1);
    expect(servicio.cotizar.calls.mostRecent().args[0].codigoDescuento).toBeNull();
    expect(componente.cotizacion?.total).toBe(69600);
  });

  it('descarta una consulta anterior al cambiar el plan', () => {
    crear();
    prepararSeleccion();
    const pendiente = new Subject<NonNullable<typeof componente.cotizacion>>();
    servicio.cotizar.and.returnValues(pendiente, of({ ...componente.cotizacion!, total: 1213360 }));
    componente.actualizarPrecio();
    expect(pendiente.observed).toBeTrue();
    componente.formularioDatos.controls.todoIncluido.setValue(true);
    expect(pendiente.observed).toBeFalse();
    expect(componente.cotizacion?.total).toBe(1213360);
  });

  it('permite reintentar una cotización vencida sin confirmar importes anteriores', () => {
    crear();
    prepararSeleccion();
    const precio = componente.cotizacion!;
    servicio.cotizar.and.returnValues(throwError(() => new TimeoutError()), of(precio));
    componente.actualizarPrecio();
    expect(componente.error).toContain('tardó demasiado');
    expect(componente.cotizando).toBeFalse();
    componente.confirmar();
    expect(servicio.crear).not.toHaveBeenCalled();
    componente.actualizarPrecio();
    expect(componente.cotizacion).toEqual(precio);
  });

  it('busca disponibilidad con los criterios y omite el tipo si es cualquiera', () => {
    crear();
    componente.formularioBusqueda.patchValue({ cantidadAdultos: 2, cantidadNinos: 1 });
    componente.buscarDisponibilidad();
    expect(servicio.buscarDisponibilidad).toHaveBeenCalledWith({
      fechaInicio: hoy, fechaFin: sumarDias(hoy, 1), cantidadAdultos: 2, cantidadNinos: 1, tipoHabitacionId: null
    });
    expect(componente.disponibles).toEqual([disponible]);
    expect(componente.amenidades(disponible)).toEqual(['Wifi', 'Aire acondicionado']);
  });

  it('descarta la lista y la habitación elegida si cambian los criterios', () => {
    crear();
    componente.buscarDisponibilidad();
    componente.elegirHabitacion(disponible);
    componente.formularioBusqueda.patchValue({ cantidadAdultos: 2 });
    expect(componente.criterios).toBeNull();
    expect(componente.habitacion).toBeNull();
  });

  it('al mover la entrada corre la salida para mantener una noche', () => {
    crear();
    componente.formularioBusqueda.controls.fechaInicio.setValue(sumarDias(hoy, 4));
    componente.ajustarSalida();
    expect(componente.formularioBusqueda.controls.fechaFin.value).toBe(sumarDias(hoy, 5));
  });

  it('no permite elegir clientes inactivos', () => {
    crear();
    componente.formularioCliente.controls.texto.setValue('mora');
    componente.buscarClientes();
    expect(clientes.buscar).toHaveBeenCalledWith('mora', 1, 10);
    expect(componente.clienteActivo(bloqueado)).toBeFalse();
    componente.elegirCliente(bloqueado);
    expect(componente.cliente).toBeNull();
  });

  it('crea la reservación con código en mayúsculas y observaciones recortadas', () => {
    crear();
    prepararSeleccion();
    expect(componente.listaParaConfirmar).toBeTrue();
    servicio.crear.and.returnValue(of(creada));
    const avisadas: unknown[] = [];
    componente.reservacionCreada.subscribe(reservacion => avisadas.push(reservacion));
    componente.formularioDatos.setValue({ codigoDescuento: ' bienvenida ', observaciones: '  Llega tarde ', todoIncluido: false });
    componente.confirmar();
    expect(servicio.crear).toHaveBeenCalledWith({
      totalEsperado: 69600,
      clienteId: 8, habitacionId: 4, fechaInicio: hoy, fechaFin: sumarDias(hoy, 1),
      cantidadAdultos: 1, cantidadNinos: 0, codigoDescuento: 'BIENVENIDA', observaciones: 'Llega tarde'
    });
    expect(componente.creada).toEqual(creada);
    expect(avisadas).toEqual([creada]);
  });

  it('envía nulos cuando no hay código ni observaciones', () => {
    crear();
    prepararSeleccion();
    servicio.crear.and.returnValue(of(creada));
    componente.confirmar();
    expect(servicio.crear.calls.mostRecent().args[0].codigoDescuento).toBeNull();
    expect(servicio.crear.calls.mostRecent().args[0].observaciones).toBeNull();
  });

  it('si la habitación se ocupó mientras tanto pide buscar de nuevo', () => {
    crear();
    prepararSeleccion();
    servicio.crear.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409 })));
    componente.confirmar();
    expect(componente.error).toContain('Busque la disponibilidad de nuevo');
    expect(componente.habitacion).toBeNull();
    expect(componente.cliente).toEqual(activo);
  });

  it('explica el error genérico de reglas de hospedaje', () => {
    crear();
    prepararSeleccion();
    servicio.crear.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 400, error: { success: false, error: 'La operación no cumple las reglas del hospedaje.' }
    })));
    componente.confirmar();
    expect(componente.error).toContain('código de descuento');
  });

  it('crear otra reservación reinicia el asistente', () => {
    crear();
    prepararSeleccion();
    servicio.crear.and.returnValue(of(creada));
    componente.confirmar();
    componente.nuevaReservacion();
    expect(componente.creada).toBeNull();
    expect(componente.cliente).toBeNull();
    expect(componente.habitacion).toBeNull();
    expect(componente.formularioBusqueda.controls.fechaInicio.value).toBe(hoy);
  });

  it('sin permiso de clientes no los busca', () => {
    crear(['Reservaciones.Crear']);
    componente.formularioCliente.controls.texto.setValue('ana');
    componente.buscarClientes();
    expect(clientes.buscar).not.toHaveBeenCalled();
  });
});
