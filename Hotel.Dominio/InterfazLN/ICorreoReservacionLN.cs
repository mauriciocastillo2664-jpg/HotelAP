namespace Hotel.Dominio.InterfazLN;

public interface ICorreoReservacionLN
{
    // se llama al crear la reservación y cuando el anticipo la confirma; si falla solo se registra en el log
    Task EncolarAsync(int reservacionId, int usuarioId, bool confirmada, CancellationToken cancellationToken = default);
}
