export interface IDatosEntrega {
  modalidad: 'Mesa' | 'Piscina' | 'RoomService';
  cargarAHabitacion: boolean;
  fechaHoraDeseada: string;
  instrucciones: string;
  codigoDescuento: string;
  mesa: string;
}

export interface IPedidoCarrito {
  esperarTodoIncluido?: boolean;
  solicitudId: string;
  modalidad: IDatosEntrega['modalidad'];
  cargarAHabitacion: boolean;
  fechaHoraDeseada: string | null;
  instrucciones: string | null;
  codigoDescuento: string | null;
  platillos: { platilloId: number; cantidad: number }[];
}
