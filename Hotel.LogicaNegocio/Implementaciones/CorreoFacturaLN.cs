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

public class CorreoFacturaLN : BaseLN<CorreoFacturaLN>, ICorreoFacturaLN
{
    private const string TipoCorreo = "Factura";
    private static readonly CultureInfo Formato = CultureInfo.GetCultureInfo("es-CR");

    private readonly IAutorizacionLN _autorizacion;
    private readonly IRestauranteFinanzasAD _procedimientos;

    public CorreoFacturaLN(
        IUnidadTrabajoEF unidadDeTrabajo,
        IMapper mapper,
        IAutorizacionLN autorizacion,
        IRestauranteFinanzasAD procedimientos,
        ILogger<CorreoFacturaLN> logger)
        : base(unidadDeTrabajo, logger, mapper)
    {
        _autorizacion = autorizacion;
        _procedimientos = procedimientos;
    }

    public async Task<Respuesta<bool>> EnviarAsync(int facturaId, int usuarioId, CancellationToken cancellationToken = default)
    {
        if (facturaId <= 0)
        {
            return Fallar<bool>("El identificador debe ser positivo.", 400);
        }

        if (!await _autorizacion.UsuarioActivoAsync(usuarioId, cancellationToken)
            || !await _autorizacion.TienePermisoAsync(usuarioId, "Facturas.Ver", cancellationToken))
        {
            var denegado = Fallar<bool>("No tiene permiso para enviar facturas.", 403);
            await AuditarAsync(facturaId, usuarioId, "Reenvío desde la web", denegado, cancellationToken);
            return denegado;
        }

        var resultado = await RegistrarAsync(facturaId, usuarioId, cancellationToken);
        await AuditarAsync(facturaId, usuarioId, "Reenvío desde la web", resultado, cancellationToken);
        return resultado;
    }

    public async Task EncolarAsync(int facturaId, int usuarioId, CancellationToken cancellationToken = default)
    {
        try
        {
            var resultado = await RegistrarAsync(facturaId, usuarioId, cancellationToken);
            await AuditarAsync(facturaId, usuarioId, "Envío automático al emitirse", resultado, cancellationToken);
            if (!resultado.Success)
            {
                _logger.LogWarning("No se encoló el correo de la factura {FacturaId}: {Error}", facturaId, resultado.Error);
            }
        }
        catch (Exception excepcion) when (excepcion is not OperationCanceledException)
        {
            // la factura ya quedó emitida; el correo se puede reenviar desde la web
            _logger.LogError(excepcion, "Falló el correo de la factura {FacturaId}.", facturaId);
        }
    }

    public async Task EncolarPorReservacionAsync(int reservacionId, int usuarioId, CancellationToken cancellationToken = default)
    {
        int? facturaId = await _unidadDeTrabajo.Repositorio<Factura>().Consultar()
            .Where(factura => factura.ReservacionId == reservacionId)
            .OrderByDescending(factura => factura.Id)
            .Select(factura => (int?)factura.Id)
            .FirstOrDefaultAsync(cancellationToken);

        if (facturaId != null)
        {
            await EncolarAsync(facturaId.Value, usuarioId, cancellationToken);
        }
    }

    private async Task<Respuesta<bool>> RegistrarAsync(int facturaId, int usuarioId, CancellationToken cancellationToken)
    {
        var factura = await _unidadDeTrabajo.Repositorio<Factura>().Consultar()
            .Where(registro => registro.Id == facturaId)
            .Select(registro => new
            {
                registro.Id,
                registro.NumeroFactura,
                registro.ClienteId,
                registro.ReservacionId,
                registro.Subtotal,
                registro.Descuento,
                registro.Impuestos,
                registro.Total,
                registro.TotalPagado,
                registro.FechaEmision,
                registro.Cliente.Nombres,
                registro.Cliente.Apellidos,
                registro.Cliente.Email
            })
            .SingleOrDefaultAsync(cancellationToken);

        if (factura == null)
        {
            return Fallar<bool>("No existe la factura solicitada.", 404);
        }

        if (string.IsNullOrWhiteSpace(factura.Email))
        {
            return Fallar<bool>("El cliente no tiene un correo registrado.", 400);
        }

        int? tipoCorreoId = await _unidadDeTrabajo.Repositorio<TipoCorreo>().Consultar()
            .Where(tipo => tipo.Nombre == TipoCorreo)
            .Select(tipo => (int?)tipo.Id)
            .SingleOrDefaultAsync(cancellationToken);

        if (tipoCorreoId == null)
        {
            return Fallar<bool>("Falta el tipo de correo Factura en la base.", 500);
        }

        var detalles = await _unidadDeTrabajo.Repositorio<FacturaDetalle>().Consultar()
            .Where(detalle => detalle.FacturaId == facturaId)
            .OrderBy(detalle => detalle.Id)
            .Select(detalle => new { detalle.Descripcion, detalle.Cantidad, detalle.Subtotal })
            .ToListAsync(cancellationToken);

        string? nombreParametro = await _unidadDeTrabajo.Repositorio<Parametro>().Consultar()
            .Where(parametro => parametro.Clave == "NombreHotel")
            .Select(parametro => parametro.Valor)
            .SingleOrDefaultAsync(cancellationToken);
        string nombreHotel = string.IsNullOrWhiteSpace(nombreParametro) ? "Hotel Palmera Dorada" : nombreParametro.Trim();

        var cuerpo = new StringBuilder()
            .AppendLine($"Estimado(a) {factura.Nombres} {factura.Apellidos}:")
            .AppendLine()
            .AppendLine($"Gracias por preferir {nombreHotel}. Le enviamos el detalle de su factura, que ya se encuentra cancelada.")
            .AppendLine()
            .AppendLine($"Factura: {factura.NumeroFactura}")
            .AppendLine($"Fecha de emisión: {factura.FechaEmision.ToString("dd/MM/yyyy HH:mm", Formato)}")
            .AppendLine()
            .AppendLine("Detalle:");

        foreach (var detalle in detalles)
        {
            string cantidad = detalle.Cantidad == 1 ? string.Empty : $" (x{detalle.Cantidad.ToString("0.##", Formato)})";
            cuerpo.AppendLine($"  - {detalle.Descripcion}{cantidad}: {Monto(detalle.Subtotal)}");
        }

        cuerpo.AppendLine()
            .AppendLine($"Subtotal: {Monto(factura.Subtotal)}");
        if (factura.Descuento > 0)
        {
            cuerpo.AppendLine($"Descuento: -{Monto(factura.Descuento)}");
        }

        cuerpo.AppendLine($"Impuestos (IVA): {Monto(factura.Impuestos)}")
            .AppendLine($"Total: {Monto(factura.Total)}")
            .AppendLine($"Pagado: {Monto(factura.TotalPagado)}")
            .AppendLine()
            .AppendLine("Si tiene alguna consulta sobre esta factura, responda a este correo o comuníquese con la recepción del hotel.");

        var resultado = await _procedimientos.RegistrarCorreoAsync(new TRegistrarCorreo
        {
            Direccion = "Enviado",
            TipoCorreoId = tipoCorreoId.Value,
            Asunto = $"Factura {factura.NumeroFactura} · {nombreHotel}",
            Cuerpo = cuerpo.ToString(),
            Destinatario = factura.Email.Trim(),
            ClienteId = factura.ClienteId,
            ReservacionId = factura.ReservacionId,
            FacturaId = factura.Id
        }, usuarioId, cancellationToken);

        if (!resultado.Success)
        {
            return Fallar<bool>(resultado.Error, resultado.EstadoHttp);
        }

        _logger.LogInformation("Se encoló el correo de la factura {FacturaId}.", factura.Id);
        return new Respuesta<bool> { Data = true };
    }

    // queda en Auditoría junto a lo demás que hace cada usuario
    private async Task AuditarAsync(int facturaId, int usuarioId, string origen, Respuesta<bool> resultado,
        CancellationToken cancellationToken)
    {
        string datos = resultado.Success ? origen : $"{origen}: {resultado.Error}";
        await _unidadDeTrabajo.Repositorio<Auditoria>().InsertarAsync(new Auditoria
        {
            UsuarioId = usuarioId > 0 ? usuarioId : null,
            Accion = "EnviarFactura",
            Entidad = "Factura",
            EntidadId = facturaId > 0 ? facturaId : null,
            Datos = datos.Length > 500 ? datos[..500] : datos,
            Resultado = resultado.Success ? "Exito" : resultado.EstadoHttp == 403 ? "Denegado" : "Fallido",
            FechaUtc = DateTime.UtcNow
        }, cancellationToken);
        await _unidadDeTrabajo.GuardarCambiosAsync(cancellationToken);
    }

    private static string Monto(decimal monto) => monto.ToString("C2", Formato);
}
