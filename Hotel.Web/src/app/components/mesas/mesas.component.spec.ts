import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { IReservacionActivaMesa } from '../../modelo/operaciones-hotel';
import { AutenticacionService } from '../../services/autenticacion.service';
import { MesasService } from '../../services/mesas.service';
import { MesasComponent } from './mesas.component';

describe('MesasComponent', () => {
  let componente: MesasComponent;
  let mesas: jasmine.SpyObj<MesasService>;
  const mesa = { id: 3, nombre: 'Mesa 3', capacidad: 4 };
  const reservacion: IReservacionActivaMesa = {
    reservacionId: 7, codigo: 'HOT-2026-12-00007', cliente: 'Ana Mora', estado: 'EnCurso', habitaciones: 'A-101'
  };

  beforeEach(() => {
    mesas = jasmine.createSpyObj<MesasService>('MesasService', ['listar', 'disponibles', 'reservacionesActivas', 'reservar', 'cambiar']);
    mesas.listar.and.returnValue(of([]));
    TestBed.configureTestingModule({
      providers: [
        { provide: MesasService, useValue: mesas },
        { provide: AutenticacionService, useValue: { tienePermiso: () => true } }
      ]
    });
    componente = TestBed.runInInjectionContext(() => new MesasComponent());
    componente.fecha = '2026-12-20';
  });

  it('al elegir una mesa pide la reservación y la reserva queda a su nombre', () => {
    mesas.reservacionesActivas.and.returnValue(of([reservacion]));
    mesas.reservar.and.returnValue(of(15));
    componente.elegir(mesa);
    expect(mesas.reservacionesActivas).toHaveBeenCalledWith('2026-12-20');
    expect(componente.reservacionId).toBe(7);
    componente.observaciones = ' Cumpleaños ';
    componente.confirmar();
    expect(mesas.reservar).toHaveBeenCalledWith(jasmine.objectContaining({ reservacionId: 7, mesaId: 3, observaciones: 'Cumpleaños' }));
    expect(componente.mensaje).toContain('#15');
    expect(componente.solicitud).toBeNull();
  });

  it('sin reservaciones activas no deja confirmar', () => {
    mesas.reservacionesActivas.and.returnValue(of([]));
    componente.elegir(mesa);
    componente.confirmar();
    expect(componente.reservacionesActivas).toEqual([]);
    expect(mesas.reservar).not.toHaveBeenCalled();
  });

  it('con varias reservaciones espera a que el personal elija una', () => {
    mesas.reservacionesActivas.and.returnValue(of([reservacion, { ...reservacion, reservacionId: 8, cliente: 'Luis Soto' }]));
    componente.elegir(mesa);
    expect(componente.reservacionId).toBeNull();
    componente.confirmar();
    expect(mesas.reservar).not.toHaveBeenCalled();
  });
});
