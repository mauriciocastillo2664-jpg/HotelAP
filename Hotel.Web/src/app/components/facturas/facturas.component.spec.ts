import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { ICliente } from '../../modelo/cliente';
import { IFactura } from '../../modelo/finanzas';
import { IReservacion } from '../../modelo/reservacion';
import { AutenticacionService } from '../../services/autenticacion.service';
import { ClienteService } from '../../services/cliente.service';
import { FinanzasService } from '../../services/finanzas.service';
import { ReservacionService } from '../../services/reservacion.service';
import { FacturasComponent } from './facturas.component';

describe('FacturasComponent', () => {
  let componente: FacturasComponent;
  let finanzas: jasmine.SpyObj<FinanzasService>;
  let clientes: jasmine.SpyObj<ClienteService>;

  const factura = (id: number, clienteId: number, fecha: string, reservacionId: number | null = null): IFactura => ({
    id, numeroFactura: `FAC-2026-00000${id}`, clienteId, reservacionId, pedidoId: reservacionId ? null : 40,
    subtotal: 100000, descuento: 0, impuestos: 16000, total: 116000, totalPagado: 116000, fechaEmision: fecha, usuarioId: 1
  });

  function crear(permisos = ['Facturas.Ver', 'Clientes.Leer']): void {
    const reservaciones = jasmine.createSpyObj<ReservacionService>('ReservacionService', ['listarTodas']);
    finanzas = jasmine.createSpyObj<FinanzasService>('FinanzasService', ['listarFacturas', 'listarDetallesFactura', 'enviarFactura']);
    clientes = jasmine.createSpyObj<ClienteService>('ClienteService', ['obtener']);
    reservaciones.listarTodas.and.returnValue(of([
      { id: 1, codigo: 'HOT-2026-12-00001', clienteId: 8 }, { id: 2, codigo: 'HOT-2026-12-00002', clienteId: 9 },
      { id: 3, codigo: 'HOT-2026-12-00003', clienteId: 8 }
    ] as IReservacion[]));
    finanzas.listarFacturas.and.returnValue(of([
      factura(1, 8, '2026-12-02T12:00:00', 1), factura(3, 8, '2026-12-03T09:00:00'),
      factura(2, 9, '2026-12-04T11:00:00', 2), factura(4, 10, '2026-12-01T08:00:00')
    ]));
    finanzas.listarDetallesFactura.and.returnValue(of([
      { id: 1, facturaId: 2, tipoConcepto: 'CargoAdicional', descripcion: 'Lavandería', cantidad: 1, precioUnitario: 5000, subtotal: 5000 }
    ]));
    clientes.obtener.and.callFake(id => of({ id, nombres: id === 9 ? 'Lucía' : 'Ana', apellidos: 'Mora', numeroIdentificacion: '1-1111-1111', email: id === 9 ? 'lucia@correo.com' : 'ana@correo.com' } as ICliente));
    TestBed.configureTestingModule({
      providers: [
        { provide: ReservacionService, useValue: reservaciones },
        { provide: FinanzasService, useValue: finanzas },
        { provide: ClienteService, useValue: clientes },
        { provide: AutenticacionService, useValue: { tienePermiso: (permiso: string) => permisos.includes(permiso) } }
      ]
    });
    componente = TestBed.runInInjectionContext(() => new FacturasComponent());
    componente.ngOnInit();
  }

  it('muestra todas las facturas, también las de clientes sin reservación, de la más reciente a la más antigua', () => {
    crear();
    expect(finanzas.listarFacturas).toHaveBeenCalledTimes(1);
    expect(componente.facturas.map(f => f.id)).toEqual([2, 3, 1, 4]);
    expect(componente.totalFacturado).toBe(464000);
    expect(componente.origen(componente.facturas[0])).toBe('HOT-2026-12-00002');
    expect(componente.origen(componente.facturas[1])).toBe('Pedido #40');
  });

  it('busca por número, cliente o código de reservación', () => {
    crear();
    componente.filtro.setValue('lucía');
    expect(componente.filtradas.map(f => f.id)).toEqual([2]);
    componente.filtro.setValue('00001');
    expect(componente.filtradas.map(f => f.id)).toEqual([1]);
    expect(componente.totalFacturado).toBe(116000);
  });

  it('sin permiso de clientes muestra el número del cliente', () => {
    crear(['Facturas.Ver']);
    expect(clientes.obtener).not.toHaveBeenCalled();
    expect(componente.nombreCliente(8)).toBe('Cliente #8');
  });

  it('abre el detalle con los conceptos y lo cierra', () => {
    crear();
    componente.seleccionar(componente.facturas[0]);
    expect(finanzas.listarDetallesFactura).toHaveBeenCalledWith(2);
    expect(componente.detalles.length).toBe(1);
    expect(componente.nombreConcepto('CargoAdicional')).toBe('Cargo adicional');
    expect(componente.identificacionCliente(9)).toBe('1-1111-1111');
    componente.cerrar();
    expect(componente.seleccionada).toBeNull();
  });

  it('envía la factura por correo y avisa a qué dirección', () => {
    crear();
    finanzas.enviarFactura.and.returnValue(of(true));
    const elegida = componente.facturas[0];
    componente.seleccionar(elegida);
    componente.enviarCorreo(elegida);
    expect(finanzas.enviarFactura).toHaveBeenCalledWith(2);
    expect(componente.mensajeEnvio).toContain('lucia@correo.com');
    expect(componente.enviando).toBeFalse();
  });

  it('muestra el error de la api si no se pudo enviar', () => {
    crear();
    finanzas.enviarFactura.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 400, error: { success: false, error: 'El cliente no tiene un correo registrado.' }
    })));
    componente.enviarCorreo(componente.facturas[0]);
    expect(componente.mensajeEnvio).toBe('');
    expect(componente.error).toContain('no tiene un correo');
  });
});
