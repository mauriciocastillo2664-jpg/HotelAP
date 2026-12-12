using System.Globalization;
using System.Text;
using AutoMapper;
using Hotel.Dominio.Entidades;
using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfacesAD;
using Hotel.Dominio.InterfazLN;
using Hotel.Utilitarios;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Hotel.LogicaNegocio.Implementaciones;

public class CorreoReservacionLN : BaseLN<CorreoReservacionLN>, ICorreoReservacionLN
{
    private const string TipoCorreo = "ConfirmacionReservacion";
    private static readonly CultureInfo Formato = CultureInfo.GetCultureInfo("es-CR");

    private readonly IRestauranteFinanzasAD _procedimientos;

    public CorreoReservacionLN(
        IUnidadTrabajoEF unidadDeTrabajo,
        IMapper mapper,
        IRestauranteFinanzasAD procedimientos,
        ILogger<CorreoReservacionLN> logger)
        : base(unidadDeTrabajo, logger, mapper)
    {
        _procedimientos = procedimientos;
    }

    public async Task EncolarAsync(int reservacionId, int usuarioId, bool confirmada, CancellationToken cancellationToken = default)
    {
        string origen = confirmada ? "Reservación confirmada" : "Reservación creada";
        try
        {
            var resultado = await RegistrarAsync(reservacionId, usuarioId, confirmada, cancellationToken);
            await AuditarAsync(reservacionId, usuarioId, origen, resultado, cancellationToken);
            if (!resultado.Success)
            {
                _logger.LogWarning("No se encoló el correo de la reservación {ReservacionId}: {Error}", reservacionId, resultado.Error);
            }
        }
        catch (Exception excepcion) when (excepcion is not OperationCanceledException)
        {
            // la reservación ya quedó guardada; un correo fallido no la deshace
            _logger.LogError(excepcion, "Falló el correo de la reservación {ReservacionId}.", reservacionId);
        }
    }

    private async Task<Respuesta<bool>> RegistrarAsync(int reservacionId, int usuarioId, bool confirmada,
        CancellationToken cancellationToken)
    {
        var reservacion = await _unidadDeTrabajo.Repositorio<Reservacion>().Consultar()
            .Where(registro => registro.Id == reservacionId)
            .Select(registro => new
            {
                registro.Id,
                registro.Codigo,
                registro.ClienteId,
                registro.FechaInicio,
                registro.FechaFin,
                registro.CantidadAdultos,
                registro.CantidadNinos,
                registro.Subtotal,
                registro.Descuento,
                registro.Impuestos,
                registro.Total,
                registro.AnticipoRequerido,
                registro.Observaciones,
                registro.Cliente.Nombres,
                registro.Cliente.Apellidos,
                registro.Cliente.Email,
                Pagado = registro.Pago == null ? 0m : registro.Pago.TotalAbonado,
                Habitaciones = registro.ReservacionHabitaciones
                    .OrderBy(habitacion => habitacion.Id)
                    .Select(habitacion => new { habitacion.Habitacion.Numero, Tipo = habitacion.Habitacion.TipoHabitacion.Nombre })
                    .ToList()
            })
            .SingleOrDefaultAsync(cancellationToken);

        if (reservacion == null)
        {
            return Fallar<bool>("No existe la reservación solicitada.", 404);
        }

        if (string.IsNullOrWhiteSpace(reservacion.Email))
        {
            return Fallar<bool>("El cliente no tiene un correo registrado.", 400);
        }

        int? tipoCorreoId = await _unidadDeTrabajo.Repositorio<TipoCorreo>().Consultar()
            .Where(tipo => tipo.Nombre == TipoCorreo)
            .Select(tipo => (int?)tipo.Id)
            .SingleOrDefaultAsync(cancellationToken);

        if (tipoCorreoId == null)
        {
            return Fallar<bool>("Falta el tipo de correo ConfirmacionReservacion en la base.", 500);
        }

        var parametros = await _unidadDeTrabajo.Repositorio<Parametro>().Consultar()
            .Where(parametro => parametro.Clave == "NombreHotel" || parametro.Clave == "HoraCheckIn" || parametro.Clave == "HoraCheckOut")
            .ToDictionaryAsync(parametro => parametro.Clave, parametro => parametro.Valor, cancellationToken);
        string nombreHotel = Leer(parametros, "NombreHotel", "Hotel Palmera Dorada");
        string horaEntrada = Leer(parametros, "HoraCheckIn", "15:00");
        string horaSalida = Leer(parametros, "HoraCheckOut", "12:00");

        int noches = reservacion.FechaFin.DayNumber - reservacion.FechaInicio.DayNumber;
        string huespedes = reservacion.CantidadNinos > 0
            ? $"{reservacion.CantidadAdultos} {(reservacion.CantidadAdultos == 1 ? "adulto" : "adultos")} y {reservacion.CantidadNinos} {(reservacion.CantidadNinos == 1 ? "niño" : "niños")}"
            : $"{reservacion.CantidadAdultos} {(reservacion.CantidadAdultos == 1 ? "adulto" : "adultos")}";

        var cuerpo = new StringBuilder()
            .AppendLine($"Estimado(a) {reservacion.Nombres} {reservacion.Apellidos}:")
            .AppendLine()
            .AppendLine(confirmada
                ? $"Recibimos el anticipo y su reservación en {nombreHotel} quedó confirmada."
                : $"Gracias por reservar en {nombreHotel}. Estos son los datos de su reservación.")
            .AppendLine()
            .AppendLine($"Código de reservación: {reservacion.Codigo}")
            .AppendLine($"Estado: {(confirmada ? "Confirmada" : "Pendiente de pago")}")
            .AppendLine($"Llegada: {Fecha(reservacion.FechaInicio)}, a partir de las {horaEntrada}")
            .AppendLine($"Salida: {Fecha(reservacion.FechaFin)}, antes de las {horaSalida}")
            .AppendLine($"Noches: {noches}")
            .AppendLine($"Huéspedes: {huespedes}");

        foreach (var habitacion in reservacion.Habitaciones)
        {
            cuerpo.AppendLine($"Habitación: {habitacion.Numero} · {habitacion.Tipo}");
        }

        if (!string.IsNullOrWhiteSpace(reservacion.Observaciones))
        {
            cuerpo.AppendLine($"Observaciones: {reservacion.Observaciones.Trim()}");
        }

        cuerpo.AppendLine()
            .AppendLine($"Subtotal: {Monto(reservacion.Subtotal)}");
        if (reservacion.Descuento > 0)
        {
            cuerpo.AppendLine($"Descuento: -{Monto(reservacion.Descuento)}");
        }

        cuerpo.AppendLine($"Impuestos (IVA): {Monto(reservacion.Impuestos)}")
            .AppendLine($"Total de la estadía: {Monto(reservacion.Total)}")
            .AppendLine($"Pagado hasta hoy: {Monto(reservacion.Pagado)}")
            .AppendLine();

        if (confirmada)
        {
            cuerpo.AppendLine("El saldo restante se cancela durante la estadía o al momento de la salida.");
        }
        else
        {
            cuerpo.AppendLine($"Para confirmar la reservación debe cancelar un anticipo de {Monto(reservacion.AnticipoRequerido)}.")
                .AppendLine("Mientras no se reciba, la reservación queda pendiente de pago.");
        }

        cuerpo.AppendLine()
            .AppendLine("Los consumos del restaurante y otros cargos de la estadía se agregan a la cuenta y se detallan en la factura.")
            .AppendLine("Si necesita cambiar o cancelar la reservación, responda a este correo o comuníquese con la recepción del hotel.");

        var resultado = await _procedimientos.RegistrarCorreoAsync(new TRegistrarCorreo
        {
            Direccion = "Enviado",
            TipoCorreoId = tipoCorreoId.Value,
            Asunto = confirmada
                ? $"Reservación {reservacion.Codigo} confirmada · {nombreHotel}"
                : $"Su reservación {reservacion.Codigo} · {nombreHotel}",
            Cuerpo = cuerpo.ToString(),
            Destinatario = reservacion.Email.Trim(),
            ClienteId = reservacion.ClienteId,
            ReservacionId = reservacion.Id
        }, usuarioId, cancellationToken);

        if (!resultado.Success)
        {
            return Fallar<bool>(resultado.Error, resultado.EstadoHttp);
        }

        _logger.LogInformation("Se encoló el correo de la reservación {ReservacionId}.", reservacion.Id);
        return new Respuesta<bool> { Data = true };
    }

    private async Task AuditarAsync(int reservacionId, int usuarioId, string origen, Respuesta<bool> resultado,
        CancellationToken cancellationToken)
    {
        string datos = resultado.Success ? origen : $"{origen}: {resultado.Error}";
        await _unidadDeTrabajo.Repositorio<Auditoria>().InsertarAsync(new Auditoria
        {
            UsuarioId = usuarioId > 0 ? usuarioId : null,
            Accion = "EnviarReservacion",
            Entidad = "Reservacion",
            EntidadId = reservacionId > 0 ? reservacionId : null,
            Datos = datos.Length > 500 ? datos[..500] : datos,
            Resultado = resultado.Success ? "Exito" : "Fallido",
            FechaUtc = DateTime.UtcNow
        }, cancellationToken);
        await _unidadDeTrabajo.GuardarCambiosAsync(cancellationToken);
    }

    private static string Leer(Dictionary<string, string> parametros, string clave, string respaldo) =>
        parametros.TryGetValue(clave, out string? valor) && !string.IsNullOrWhiteSpace(valor) ? valor.Trim() : respaldo;

    private static string Fecha(DateOnly fecha) => fecha.ToString("dddd d 'de' MMMM 'de' yyyy", Formato);

    private static string Monto(decimal monto) => monto.ToString("C2", Formato);
}
