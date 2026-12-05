import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { FilaReporte } from '../../modelo/administracion';
import { AdministracionService } from '../../services/administracion.service';
import { AutenticacionService } from '../../services/autenticacion.service';
import { ReportesComponent } from './reportes.component';

describe('ReportesComponent', () => {
  let componente: ReportesComponent;
  let servicio: jasmine.SpyObj<AdministracionService>;
  const datos: Record<string, FilaReporte[]> = {
    'ocupacion-actual': [{ estado: 'Disponible', cantidad: 6 }, { estado: 'Ocupada', cantidad: 2 }],
    'reservaciones-detalle': [
      { codigo: 'HOT-1', estado: 'Cancelada', total: 100, saldo: 0 },
      { codigo: 'HOT-2', estado: 'EnCurso', total: 300, saldo: 50 }
    ],
    'ingresos-por-mes': [
      { anio: 2026, mes: 11, metodoPago: 'Efectivo', origen: 'Hospedaje', total: 1000 },
      { anio: 2026, mes: 12, metodoPago: 'Tarjeta', origen: 'Restaurante', total: 500.5 }
    ],
    'tiempos-preparacion': [
      { pedidoId: 1, inicioPreparacion: '2026-12-04T12:00:00', listo: '2026-12-04T12:30:00', minutosReales: 30, minutosEstimados: 20 },
      { pedidoId: 2, inicioPreparacion: '2026-12-04T13:00:00', listo: '2026-12-04T13:10:00', minutosReales: 10, minutosEstimados: 15 }
    ]
  };

  function crear(permisos = ['Reportes.Ver']): void {
    servicio = jasmine.createSpyObj<AdministracionService>('AdministracionService', ['consultarReporte']);
    servicio.consultarReporte.and.callFake(ruta => of(datos[ruta] ?? []));
    TestBed.configureTestingModule({
      providers: [
        { provide: AdministracionService, useValue: servicio },
        { provide: AutenticacionService, useValue: { tienePermiso: (permiso: string) => permisos.includes(permiso) } }
      ]
    });
    componente = TestBed.runInInjectionContext(() => new ReportesComponent());
    componente.ngOnInit();
  }

  const abrir = (id: string) => componente.abrir(componente.disponibles.find(reporte => reporte.id === id)!);

  it('solo ofrece los reportes que permite la cuenta y abre el primero', () => {
    crear();
    expect(componente.disponibles.some(reporte => reporte.permiso === 'Usuarios.Gestionar')).toBeFalse();
    expect(componente.reporte?.id).toBe('ocupacion');
    expect(servicio.consultarReporte).toHaveBeenCalledWith('ocupacion-actual');
    expect(componente.indicadores.map(i => i.valor)).toEqual(['8', '2', '25 %']);
  });

  it('con permiso de usuarios agrega los reportes de cuentas', () => {
    crear(['Reportes.Ver', 'Usuarios.Gestionar']);
    expect(componente.grupos.find(grupo => grupo.nombre === 'Sistema')?.reportes.length).toBe(3);
  });

  it('ordena por mes, formatea y busca sin importar tildes', () => {
    crear();
    abrir('ingresos');
    const [mes, , , total] = componente.reporte!.columnas;
    expect(componente.filtradas.map(f => f['periodo'])).toEqual(['2026-12', '2026-11']);
    expect(componente.formatear(mes, componente.filtradas[0])).toBe('diciembre 2026');
    expect(componente.formatear(total, componente.filtradas[0])).toContain('500,50');

    componente.ordenarPor(total);
    expect(componente.filtradas[0]['total']).toBe(1000);
    componente.ordenarPor(total);
    expect(componente.filtradas[0]['total']).toBe(500.5);

    componente.busqueda.setValue('NOVIEMBRE');
    expect(componente.filtradas.length).toBe(1);
  });

  it('calcula la diferencia de los tiempos de cocina', () => {
    crear();
    abrir('tiempos');
    const diferencia = componente.reporte!.columnas.find(c => c.campo === 'diferencia')!;
    const fila = componente.filtradas.find(f => f['pedidoId'] === 1)!;
    expect(componente.formatear(diferencia, fila)).toBe('+10 min');
    expect(componente.claseValor(diferencia, fila)).toBe('valor-alerta');
    expect(componente.indicadores.map(i => i.valor)).toEqual(['2', '20 min', '1']);
  });

  it('pagina de a 25 filas', () => {
    crear();
    servicio.consultarReporte.and.returnValue(of(Array.from({ length: 60 }, (_, i) => ({ pedidoId: i + 1 }))));
    abrir('tiempos');
    expect(componente.totalPaginas).toBe(3);
    componente.irAPagina(9);
    expect(componente.pagina).toBe(3);
    expect(componente.filasPagina.length).toBe(10);
  });

  it('deja fuera las canceladas y muestra los estados legibles', () => {
    crear();
    abrir('reservaciones');
    const [cantidad, total, saldo] = componente.indicadores;
    expect(cantidad.detalle).toBe('1 cancelada');
    expect(total.valor).toContain('300,00');
    expect(saldo.valor).toContain('50,00');
    const estado = componente.reporte!.columnas.find(c => c.campo === 'estado')!;
    expect(componente.formatear(estado, { estado: 'EnCurso' })).toBe('En curso');
  });

  it('muestra el error del reporte', () => {
    crear();
    servicio.consultarReporte.and.returnValue(throwError(() => new HttpErrorResponse({ status: 403 })));
    abrir('platillos');
    expect(componente.error).toContain('no tiene permiso');
  });
});
