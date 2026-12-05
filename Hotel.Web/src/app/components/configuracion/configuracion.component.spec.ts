import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { IParametro, ITemporada } from '../../modelo/administracion';
import { AdministracionService } from '../../services/administracion.service';
import { ConfiguracionComponent } from './configuracion.component';

describe('ConfiguracionComponent', () => {
  let componente: ConfiguracionComponent;
  let servicio: jasmine.SpyObj<AdministracionService>;

  const parametro = (id: number, clave: string, valor: string, tipoDato: IParametro['tipoDato']): IParametro => ({
    id, clave, valor, tipoDato, descripcion: null, fechaModificacion: '2026-12-01T10:00:00'
  });
  const temporada = (id: number, nombre: string, fechaInicio: string, fechaFin: string, porcentajeRecargo: number, activo = true): ITemporada => ({
    id, nombre, fechaInicio, fechaFin, porcentajeRecargo, activo
  });

  beforeEach(() => {
    servicio = jasmine.createSpyObj<AdministracionService>('AdministracionService', [
      'listarParametros', 'listarTemporadas', 'modificarParametro', 'crearTemporada', 'modificarTemporada', 'desactivarTemporada'
    ]);
    servicio.listarParametros.and.returnValue(of([
      parametro(1, 'IVA', '16', 'Decimal'), parametro(2, 'HoraCheckIn', '15:00', 'Hora'), parametro(3, 'ClaveNueva', 'x', 'Texto')
    ]));
    servicio.listarTemporadas.and.returnValue(of([
      temporada(1, 'Navidad', '2026-12-01', '2027-01-06', 25),
      temporada(2, 'Semana Santa', '2027-03-21', '2027-03-28', 20),
      temporada(3, 'Verano 2025', '2025-06-15', '2025-08-31', 15)
    ]));
    servicio.modificarParametro.and.callFake(p => of({ ...p, fechaModificacion: '2026-12-04T10:00:00' }));
    servicio.crearTemporada.and.callFake(t => of({ ...t, id: 9 }));
    servicio.modificarTemporada.and.callFake(t => of(t));
    servicio.desactivarTemporada.and.returnValue(of(true));
    TestBed.configureTestingModule({ providers: [{ provide: AdministracionService, useValue: servicio }] });
    componente = TestBed.runInInjectionContext(() => new ConfiguracionComponent());
    componente.hoy = '2026-12-04';
    componente.ngOnInit();
  });

  it('agrupa los parámetros y deja los desconocidos en Otros', () => {
    expect(componente.grupos.map(g => g.nombre)).toEqual(['Horarios', 'Cobros e impuestos', 'Otros']);
  });

  it('valida antes de guardar un parámetro y no envía si no cambió', () => {
    const iva = componente.parametros[0];
    componente.editarParametro(iva);
    componente.formularioParametro.setValue({ valor: '120' });
    componente.guardarParametro();
    expect(componente.errorParametro).toContain('entre 0 y 100');
    expect(servicio.modificarParametro).not.toHaveBeenCalled();

    componente.formularioParametro.setValue({ valor: '16' });
    componente.guardarParametro();
    expect(servicio.modificarParametro).not.toHaveBeenCalled();
    expect(componente.editandoParametro).toBeNull();
  });

  it('guarda el nuevo valor del parámetro', () => {
    componente.editarParametro(componente.parametros[0]);
    componente.formularioParametro.setValue({ valor: ' 13 ' });
    componente.guardarParametro();
    expect(servicio.modificarParametro).toHaveBeenCalledWith(jasmine.objectContaining({ id: 1, clave: 'IVA', valor: '13' }));
    expect(componente.parametros[0].valor).toBe('13');
    expect(componente.mensajeParametros).toContain('13 %');
  });

  it('muestra el error de la API al guardar un parámetro', () => {
    servicio.modificarParametro.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 400, error: { error: 'La hora debe tener formato HH:mm.' }
    })));
    componente.editarParametro(componente.parametros[1]);
    componente.formularioParametro.setValue({ valor: '14:00' });
    componente.guardarParametro();
    expect(componente.errorParametro).toBe('La hora debe tener formato HH:mm.');
    expect(componente.editandoParametro).not.toBeNull();
  });

  it('muestra la temporada de hoy y oculta las finalizadas', () => {
    expect(componente.temporadaActual?.nombre).toBe('Navidad');
    expect(componente.temporadasVisibles.map(t => t.id)).toEqual([1, 2]);
    expect(componente.temporadasOcultas).toBe(1);
    componente.mostrarFinalizadas = true;
    expect(componente.temporadasVisibles.length).toBe(3);
  });

  it('crea una temporada y avisa si se cruza con otra', () => {
    componente.nuevaTemporada();
    componente.formularioTemporada.setValue({ nombre: ' Fin de año ', fechaInicio: '2026-12-28', fechaFin: '2027-01-02', porcentajeRecargo: 30 });
    expect(componente.traslapes.map(t => t.nombre)).toEqual(['Navidad']);
    expect(componente.noches).toBe(6);
    componente.guardarTemporada();
    expect(servicio.crearTemporada).toHaveBeenCalledWith({
      id: 0, nombre: 'Fin de año', fechaInicio: '2026-12-28', fechaFin: '2027-01-02', porcentajeRecargo: 30, activo: true
    });
    expect(componente.temporadas.some(t => t.id === 9)).toBeTrue();
    expect(componente.editorTemporadaAbierto).toBeFalse();
  });

  it('no guarda una temporada con la fecha final antes de la inicial', () => {
    componente.nuevaTemporada();
    componente.formularioTemporada.setValue({ nombre: 'Mal', fechaInicio: '2027-02-10', fechaFin: '2027-02-01', porcentajeRecargo: 10 });
    componente.guardarTemporada();
    expect(servicio.crearTemporada).not.toHaveBeenCalled();
    expect(componente.rangoInvalido).toBeTrue();
  });

  it('desactiva con confirmación y reactiva con Modificar', () => {
    componente.prepararCambioTemporada(componente.temporadas[1]);
    componente.confirmarCambioTemporada();
    expect(servicio.desactivarTemporada).toHaveBeenCalledWith(2);
    expect(componente.temporadas[1].activo).toBeFalse();

    componente.prepararCambioTemporada(componente.temporadas[1]);
    componente.confirmarCambioTemporada();
    expect(servicio.modificarTemporada).toHaveBeenCalledWith(jasmine.objectContaining({ id: 2, activo: true }));
    expect(componente.temporadas[1].activo).toBeTrue();
    expect(componente.cambioTemporada).toBeNull();
  });
});
