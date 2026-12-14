using Hotel.AccesoDatos.Contexto;
using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfacesAD;
using Hotel.Utilitarios;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using System.Data;

namespace Hotel.AccesoDatos.Implementaciones;

public class PagoSimuladoAD : IPagoSimuladoAD
{
    private enum TipoPago
    {
        Anticipo,
        Saldo,
        Pedido
    }

    private readonly string _cadenaConexion;

    public PagoSimuladoAD(HotelContext contexto)
    {
        _cadenaConexion = contexto.Database.GetConnectionString()
            ?? throw new InvalidOperationException("Falta configurar HotelBD.");
    }

    public Task<Respuesta<TComprobantePagoSimulado>> PagarAnticipoAsync(
        TPagoSimulado datos, int usuarioId, CancellationToken cancellationToken = default)
    {
        return RegistrarAsync(datos.ReservacionId, null, datos.SolicitudId, datos.MontoEsperado,
            TipoPago.Anticipo, usuarioId, cancellationToken);
    }

    public Task<Respuesta<TComprobantePagoSimulado>> PagarSaldoAsync(
        TPagoSimulado datos, int usuarioId, CancellationToken cancellationToken = default)
    {
        return RegistrarAsync(datos.ReservacionId, null, datos.SolicitudId, datos.MontoEsperado,
            TipoPago.Saldo, usuarioId, cancellationToken);
    }

    public Task<Respuesta<TComprobantePagoSimulado>> PagarPedidoAsync(
        TPagoPedidoSimulado datos, int usuarioId, CancellationToken cancellationToken = default)
    {
        return RegistrarAsync(null, datos.PedidoId, datos.SolicitudId, datos.MontoEsperado,
            TipoPago.Pedido, usuarioId, cancellationToken);
    }

    private async Task<Respuesta<TComprobantePagoSimulado>> RegistrarAsync(
        int? reservacionId, int? pedidoId, Guid solicitudId, decimal montoEsperado,
        TipoPago tipo, int usuarioId, CancellationToken cancellationToken)
    {
        // Conserva las referencias del endpoint de anticipo usado por los APK anteriores.
        string sufijo = tipo == TipoPago.Anticipo ? string.Empty : tipo == TipoPago.Saldo ? "S-" : "P-";
        string referencia = $"SIM-{usuarioId}-{sufijo}{solicitudId:N}";
        await using var conexion = new SqlConnection(_cadenaConexion);
        await conexion.OpenAsync(cancellationToken);
        await using var transaccion = (SqlTransaction)await conexion.BeginTransactionAsync(cancellationToken);
        try
        {
            await using var bloqueo = new SqlCommand("""
                DECLARE @resultado int;
                EXEC @resultado = sys.sp_getapplock @Resource=@recurso,
                    @LockMode=N'Exclusive', @LockOwner=N'Transaction', @LockTimeout=10000;
                SELECT @resultado;
                """, conexion, transaccion);
            bloqueo.Parameters.AddWithValue("@recurso", referencia);
            if (Convert.ToInt32(await bloqueo.ExecuteScalarAsync(cancellationToken)) < 0)
            {
                return Rechazar("El pago sigue en proceso. Reintente la misma confirmación.", 409);
            }

            // La autorización se comprueba también dentro de la transacción del pago.
            await using var permiso = new SqlCommand("""
                SELECT COUNT(*) FROM dbo.Usuarios u WITH (HOLDLOCK)
                JOIN dbo.EstadosUsuario eu ON eu.Id=u.EstadoUsuarioId
                JOIN dbo.Clientes c WITH (HOLDLOCK) ON c.Id=u.ClienteId
                JOIN dbo.EstadosUsuario ec ON ec.Id=c.EstadoUsuarioId
                WHERE u.Id=@usuario AND eu.PermiteAcceso=1 AND ec.PermiteAcceso=1
                    AND EXISTS (SELECT 1 FROM dbo.UsuarioRoles ur WITH (HOLDLOCK)
                        JOIN dbo.RolPermisos rp WITH (HOLDLOCK) ON rp.RolId=ur.RolId
                        JOIN dbo.Permisos p ON p.Id=rp.PermisoId
                        WHERE ur.UsuarioId=u.Id AND p.Codigo=@permiso);
                """, conexion, transaccion);
            permiso.Parameters.AddWithValue("@usuario", usuarioId);
            permiso.Parameters.AddWithValue("@permiso", tipo == TipoPago.Pedido ? "Pedidos.Propios" : "Reservaciones.Propias");
            if (Convert.ToInt32(await permiso.ExecuteScalarAsync(cancellationToken)) != 1)
            {
                return Rechazar("Su cuenta no está habilitada para esta operación.", 403);
            }

            var anterior = await ObtenerComprobanteAsync(conexion, transaccion, referencia, usuarioId, cancellationToken);
            if (anterior != null)
            {
                if (anterior.ReservacionId != (reservacionId ?? 0) || anterior.PedidoId != pedidoId || anterior.Monto != montoEsperado)
                {
                    return Rechazar("La confirmación ya corresponde a otro pago. Actualice la cuenta.", 409);
                }
                await transaccion.CommitAsync(cancellationToken);
                return new Respuesta<TComprobantePagoSimulado> { Data = anterior };
            }

            // Todos los canales bloquean primero la cuenta y luego la reserva o el pedido.
            await using var cuenta = new SqlCommand("""
                SELECT p.Id FROM dbo.Pagos p WITH (UPDLOCK, HOLDLOCK)
                JOIN dbo.Usuarios u ON u.ClienteId=p.ClienteId
                WHERE u.Id=@usuario AND ((@reserva IS NOT NULL AND p.ReservacionId=@reserva)
                    OR (@pedido IS NOT NULL AND p.PedidoId=@pedido));
                """, conexion, transaccion);
            cuenta.Parameters.AddWithValue("@usuario", usuarioId);
            cuenta.Parameters.Add("@reserva", SqlDbType.Int).Value = (object?)reservacionId ?? DBNull.Value;
            cuenta.Parameters.Add("@pedido", SqlDbType.Int).Value = (object?)pedidoId ?? DBNull.Value;
            if (await cuenta.ExecuteScalarAsync(cancellationToken) == null)
            {
                return Rechazar("No encontramos una cuenta propia para este pago.", 404);
            }

            decimal monto;
            bool pendienteAntes = false;
            string consulta = tipo == TipoPago.Pedido ? """
                SELECT pr.EstadoPedidoId, p.Saldo, p.Saldo, pr.CargoAHabitacion, p.FacturaId,
                    p.EstadoPagoId, CONVERT(date,GETDATE()) fechaFin
                FROM dbo.PedidosRestaurante pr WITH (UPDLOCK, HOLDLOCK)
                JOIN dbo.Pagos p ON p.PedidoId=pr.Id
                WHERE pr.Id=@id AND EXISTS(SELECT 1 FROM dbo.Usuarios u WHERE u.Id=@usuario AND u.ClienteId=pr.ClienteId);
                """ : """
                SELECT r.EstadoReservacionId, r.AnticipoRequerido-p.TotalAbonado, p.Saldo,
                    CONVERT(bit,0) cargoHabitacion, p.FacturaId, p.EstadoPagoId, r.FechaFin
                FROM dbo.Reservaciones r WITH (UPDLOCK, HOLDLOCK)
                JOIN dbo.Pagos p ON p.ReservacionId=r.Id
                WHERE r.Id=@id AND EXISTS(SELECT 1 FROM dbo.Usuarios u WHERE u.Id=@usuario AND u.ClienteId=r.ClienteId);
                """;
            await using (var consultar = new SqlCommand(consulta, conexion, transaccion))
            {
                consultar.Parameters.AddWithValue("@id", reservacionId ?? pedidoId!.Value);
                consultar.Parameters.AddWithValue("@usuario", usuarioId);
                await using var lector = await consultar.ExecuteReaderAsync(cancellationToken);
                if (!await lector.ReadAsync(cancellationToken))
                {
                    return Rechazar("La cuenta ya no está disponible.", 409);
                }
                int estado = lector.GetInt32(0);
                decimal saldo = lector.GetDecimal(2);
                pendienteAntes = tipo != TipoPago.Pedido && estado == 1;
                bool cerrada = !lector.IsDBNull(4) || lector.GetInt32(5) == 4 || saldo <= 0;
                if (tipo == TipoPago.Pedido)
                {
                    cerrada |= estado == 7 || lector.GetBoolean(3);
                }
                else
                {
                    DateTime hoy = DateTimeOffset.UtcNow.ToOffset(TimeSpan.FromHours(-6)).Date;
                    cerrada |= estado is not (1 or 2 or 3) || estado != 3 && lector.GetDateTime(6).Date < hoy;
                    cerrada |= tipo == TipoPago.Anticipo && estado != 1;
                }
                monto = tipo == TipoPago.Anticipo ? lector.GetDecimal(1) : saldo;
                if (cerrada || monto <= 0 || monto > saldo)
                {
                    return Rechazar("La cuenta ya está pagada, cerrada o cambió. Actualice los datos.", 409);
                }
            }
            if (monto != montoEsperado)
            {
                return Rechazar("El monto cambió, posiblemente por un pago en recepción. Actualice y confirme el importe nuevo.", 409);
            }

            await using var metodo = new SqlCommand("""
                SELECT Id FROM dbo.MetodosPago WITH (HOLDLOCK)
                WHERE Nombre=N'Pago simulado' AND Activo=1;
                """, conexion, transaccion);
            object? metodoId = await metodo.ExecuteScalarAsync(cancellationToken);
            if (metodoId == null)
            {
                return Rechazar("El pago desde la app todavía no está configurado.", 503);
            }
            // Sólo se registran importes e identificadores. Nunca se reciben datos de tarjeta.
            await using var registrar = new SqlCommand(tipo == TipoPago.Pedido ? "dbo.sp_PagarPedido" : "dbo.sp_RegistrarAbono", conexion, transaccion)
            {
                CommandType = CommandType.StoredProcedure
            };
            if (tipo == TipoPago.Pedido)
            {
                registrar.Parameters.AddWithValue("@PedidoId", pedidoId!.Value);
            }
            else
            {
                registrar.Parameters.AddWithValue("@ReservacionId", reservacionId!.Value);
                var importe = registrar.Parameters.Add("@Monto", SqlDbType.Decimal);
                importe.Precision = 10;
                importe.Scale = 2;
                importe.Value = monto;
            }
            registrar.Parameters.AddWithValue("@MetodoPagoId", Convert.ToInt32(metodoId));
            registrar.Parameters.Add("@Referencia", SqlDbType.NVarChar, 100).Value = referencia;
            registrar.Parameters.AddWithValue("@UsuarioId", usuarioId);
            await registrar.ExecuteNonQueryAsync(cancellationToken);

            await using var auditoria = new SqlCommand("""
                INSERT INTO dbo.Auditoria (UsuarioId, Accion, Entidad, EntidadId, Datos, Resultado, FechaUtc)
                VALUES (@usuario, @accion, @entidad, @id, N'Demostración sin cobro real', N'Exito', SYSUTCDATETIME());
                """, conexion, transaccion);
            auditoria.Parameters.AddWithValue("@usuario", usuarioId);
            auditoria.Parameters.AddWithValue("@accion", tipo == TipoPago.Anticipo ? "PagarAnticipoSimulado" : "Pagar" + tipo + "Simulado");
            auditoria.Parameters.AddWithValue("@entidad", tipo == TipoPago.Pedido ? "Pedido" : "Reservacion");
            auditoria.Parameters.AddWithValue("@id", reservacionId ?? pedidoId!.Value);
            await auditoria.ExecuteNonQueryAsync(cancellationToken);

            var comprobante = await ObtenerComprobanteAsync(conexion, transaccion, referencia, usuarioId, cancellationToken);
            if (comprobante == null)
            {
                return Rechazar("No se pudo comprobar el pago. Reintente la misma confirmación.", 409);
            }
            if (comprobante.Monto != montoEsperado)
            {
                return Rechazar("El importe se actualizó. Revise la cuenta antes de confirmar el pago.", 409);
            }
            comprobante.RecienRegistrado = true;
            comprobante.ConfirmoReservacion = pendienteAntes && comprobante.EstadoReservacionId == 2;
            await transaccion.CommitAsync(cancellationToken);
            return new Respuesta<TComprobantePagoSimulado> { Data = comprobante };
        }
        catch (SqlException error) when (error.Number is >= 50001 and <= 50004 || error.Number is 1205 or 2601 or 2627)
        {
            return Rechazar("La cuenta cambió mientras se registraba el pago. Actualice los datos y reintente.", 409);
        }
    }

    private static async Task<TComprobantePagoSimulado?> ObtenerComprobanteAsync(
        SqlConnection conexion, SqlTransaction transaccion, string referencia,
        int usuarioId, CancellationToken cancellationToken)
    {
        await using var comando = new SqlCommand("""
            SELECT a.Id, p.ReservacionId, a.Monto, p.TotalAbonado, p.Saldo,
                COALESCE(r.EstadoReservacionId,0), a.Estado, p.Id, p.PedidoId, p.FacturaId
            FROM dbo.Abonos a
            JOIN dbo.Pagos p ON p.Id=a.PagoId
            LEFT JOIN dbo.Reservaciones r ON r.Id=p.ReservacionId
            JOIN dbo.Usuarios u ON u.ClienteId=p.ClienteId
            WHERE a.Referencia=@referencia AND a.UsuarioId=@usuario AND u.Id=@usuario;
            """, conexion, transaccion);
        comando.Parameters.AddWithValue("@referencia", referencia);
        comando.Parameters.AddWithValue("@usuario", usuarioId);
        await using var lector = await comando.ExecuteReaderAsync(cancellationToken);
        if (!await lector.ReadAsync(cancellationToken))
        {
            return null;
        }
        return new TComprobantePagoSimulado
        {
            AbonoId = lector.GetInt32(0),
            ReservacionId = lector.IsDBNull(1) ? 0 : lector.GetInt32(1),
            Monto = lector.GetDecimal(2),
            TotalAbonado = lector.GetDecimal(3),
            Saldo = lector.GetDecimal(4),
            EstadoReservacionId = lector.GetInt32(5),
            EstadoAbono = lector.GetString(6),
            PagoId = lector.GetInt32(7),
            PedidoId = lector.IsDBNull(8) ? null : lector.GetInt32(8),
            FacturaId = lector.IsDBNull(9) ? null : lector.GetInt32(9)
        };
    }

    private static Respuesta<TComprobantePagoSimulado> Rechazar(string mensaje, int estadoHttp)
    {
        return new Respuesta<TComprobantePagoSimulado> { Success = false, Error = mensaje, EstadoHttp = estadoHttp };
    }
}
