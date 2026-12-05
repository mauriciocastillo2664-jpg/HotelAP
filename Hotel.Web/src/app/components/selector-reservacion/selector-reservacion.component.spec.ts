import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { ICliente } from '../../modelo/cliente';
import { IReservacion } from '../../modelo/reservacion';
import { AutenticacionService } from '../../services/autenticacion.service';
import { ClienteService } from '../../services/cliente.service';
import { ReservacionService } from '../../services/reservacion.service';
import { SelectorReservacionComponent } from './selector-reservacion.component';

describe('SelectorReservacionComponent', () => {
  let fixture: ComponentFixture<SelectorReservacionComponent>;
  let componente: SelectorReservacionComponent;
  let clientes: jasmine.SpyObj<ClienteService>;

  const base = {
    codigo: 'HOT-2026-12-00001', clienteId: 8, fechaInicio: '2026-12-08', fechaFin: '2026-12-10',
    estadoReservacionId: 1, total: 116000, anticipoRequerido: 34800
  } as IReservacion;
  const lista: IReservacion[] = [
    { ...base, id: 1 },
    { ...base, id: 2, codigo: 'HOT-2026-12-00002', estadoReservacionId: 2, clienteId: 9 },
    { ...base, id: 3, codigo: 'HOT-2026-12-00003', estadoReservacionId: 3 },
    { ...base, id: 4, codigo: 'HOT-2026-12-00004', estadoReservacionId: 4 },
    ...Array.from({ length: 12 }, (_, i) => ({ ...base, id: 10 + i, codigo: `HOT-2026-11-000${10 + i}`, estadoReservacionId: 5 }))
  ];

  function crear(entradas: Record<string, unknown> = {}, permisos = ['Clientes.Leer']): void {
    const reservaciones = jasmine.createSpyObj<ReservacionService>('ReservacionService', ['listarTodas']);
    clientes = jasmine.createSpyObj<ClienteService>('ClienteService', ['obtener']);
    reservaciones.listarTodas.and.returnValue(of(lista));
    clientes.obtener.and.callFake(id => of({ id, nombres: id === 9 ? 'Lucía' : 'Ana', apellidos: 'Mora' } as ICliente));
    TestBed.configureTestingModule({
      imports: [SelectorReservacionComponent],
      providers: [
        { provide: ReservacionService, useValue: reservaciones },
        { provide: ClienteService, useValue: clientes },
        { provide: AutenticacionService, useValue: { tienePermiso: (permiso: string) => permisos.includes(permiso) } }
      ]
    });
    fixture = TestBed.createComponent(SelectorReservacionComponent);
    componente = fixture.componentInstance;
    Object.entries(entradas).forEach(([nombre, valor]) => fixture.componentRef.setInput(nombre, valor));
  }

  it('muestra solo los estados permitidos, del más reciente al más antiguo', () => {
    crear({ estados: [1, 2, 3] });
    fixture.detectChanges();
    expect(componente.filtradas.map(r => r.id)).toEqual([3, 2, 1]);
    expect(clientes.obtener).toHaveBeenCalledTimes(2);
  });

  it('busca por código o por nombre del cliente y filtra por estado', () => {
    crear({ estados: [1, 2, 3] });
    fixture.detectChanges();
    componente.filtro.setValue('lucía');
    expect(componente.filtradas.map(r => r.id)).toEqual([2]);
    componente.filtro.setValue('00003');
    expect(componente.filtradas.map(r => r.id)).toEqual([3]);
    componente.filtro.setValue('');
    componente.filtrarEstado(1);
    expect(componente.filtradas.map(r => r.id)).toEqual([1]);
    expect(componente.contarEstado(2)).toBe(1);
  });

  it('pagina de diez en diez', () => {
    crear();
    fixture.detectChanges();
    expect(componente.totalPaginas).toBe(2);
    expect(componente.visibles.length).toBe(10);
    componente.pagina = 2;
    expect(componente.visibles.length).toBe(6);
  });

  it('elige sola la reservación inicial y no emite si está deshabilitado', () => {
    crear({ inicialId: 2 });
    const elegidas: number[] = [];
    componente.seleccion.subscribe(r => elegidas.push(r.id));
    fixture.detectChanges();
    expect(elegidas).toEqual([2]);
    fixture.componentRef.setInput('deshabilitado', true);
    componente.elegir(lista[0]);
    expect(elegidas).toEqual([2]);
  });

  it('sin permiso de clientes muestra el número del cliente', () => {
    crear({}, []);
    fixture.detectChanges();
    expect(clientes.obtener).not.toHaveBeenCalled();
    expect(componente.nombreCliente(8)).toBe('Cliente #8');
  });

  it('actualizar reemplaza la fila sin volver a consultar', () => {
    crear();
    fixture.detectChanges();
    componente.actualizar({ ...lista[0], estadoReservacionId: 2 });
    expect(componente.todas.find(r => r.id === 1)?.estadoReservacionId).toBe(2);
  });
});
