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
    private readonly string _cadenaConexion;

    public PagoSimuladoAD(HotelContext contexto)
    {
        _cadenaConexion = contexto.Database.GetConnectionString()
            ?? throw new InvalidOperationException("Falta configurar HotelBD.");
    }

    public async Task<Respuesta<TComprobantePagoSimulado>> PagarAnticipoAsync(
        TPagoSimulado datos,
        int usuarioId,
        CancellationToken cancellationToken = default)
    {
        string referencia = $"SIM-{usuarioId}-{datos.SolicitudId:N}";
        await using var conexion = new SqlConnection(_cadenaConexion);
        await conexion.OpenAsync(cancellationToken);
        await using var transaccion = (SqlTransaction)await conexion.BeginTransactionAsync(cancellationToken);

        try
        {
            // Serializa reintentos de la misma solicitud, incluso desde dos pestañas.
            await using var bloqueo = new SqlCommand("""
                DECLARE @resultado int;
                EXEC @resultado = sys.sp_getapplock @Resource=@recurso,
                    @LockMode=N'Exclusive', @LockOwner=N'Transaction', @LockTimeout=10000;
                SELECT @resultado;
                """, conexion, transaccion);
            bloqueo.Parameters.AddWithValue("@recurso", referencia);
            if (Convert.ToInt32(await bloqueo.ExecuteScalarAsync(cancellationToken)) < 0)
            {
                return Rechazar("El pago sigue en proceso. Reintentá la misma confirmación.", 409);
            }

            // La identidad, el cliente activo y los permisos se vuelven a comprobar dentro de la transacción.
            await using var permiso = new SqlCommand("""
                SELECT COUNT(*) FROM dbo.Usuarios u WITH (HOLDLOCK)
                INNER JOIN dbo.EstadosUsuario eu ON eu.Id=u.EstadoUsuarioId
                INNER JOIN dbo.Clientes c WITH (HOLDLOCK) ON c.Id=u.ClienteId
                INNER JOIN dbo.EstadosUsuario ec ON ec.Id=c.EstadoUsuarioId
                WHERE u.Id=@usuario AND eu.PermiteAcceso=1 AND ec.PermiteAcceso=1
                    AND EXISTS (
                        SELECT 1 FROM dbo.UsuarioRoles ur WITH (HOLDLOCK)
                        INNER JOIN dbo.RolPermisos rp WITH (HOLDLOCK) ON rp.RolId=ur.RolId
                        INNER JOIN dbo.Permisos p ON p.Id=rp.PermisoId
                        WHERE ur.UsuarioId=u.Id AND p.Codigo=N'Reservaciones.Propias');
                """, conexion, transaccion);
            permiso.Parameters.AddWithValue("@usuario", usuarioId);
            if (Convert.ToInt32(await permiso.ExecuteScalarAsync(cancellationToken)) != 1)
            {
                return Rechazar("Tu cuenta no está habilitada para esta operación.", 403);
            }

            var anterior = await ObtenerComprobanteAsync(conexion, transaccion, referencia, usuarioId, cancellationToken);
            if (anterior != null)
            {
                if (anterior.ReservacionId != datos.ReservacionId || anterior.Monto != datos.MontoEsperado)
                {
                    return Rechazar("La confirmación ya corresponde a otro pago. Actualizá la reservación.", 409);
                }
                await transaccion.CommitAsync(cancellationToken);
                return new Respuesta<TComprobantePagoSimulado> { Data = anterior };
            }

            // Recepción bloquea esta misma cuenta. El monto se calcula después de tomar el bloqueo.
            await using var cuenta = new SqlCommand("""
                SELECT p.Id FROM dbo.Pagos p WITH (UPDLOCK, HOLDLOCK)
                INNER JOIN dbo.Usuarios u ON u.ClienteId=p.ClienteId
                WHERE p.ReservacionId=@reservacion AND u.Id=@usuario;
                """, conexion, transaccion);
            cuenta.Parameters.AddWithValue("@reservacion", datos.ReservacionId);
            cuenta.Parameters.AddWithValue("@usuario", usuarioId);
            object? pago = await cuenta.ExecuteScalarAsync(cancellationToken);
            if (pago == null)
            {
                return Rechazar("No encontramos una cuenta propia para esta reservación.", 404);
            }

            await using var consultar = new SqlCommand("""
                SELECT r.EstadoReservacionId, r.AnticipoRequerido-p.TotalAbonado AS Pendiente, p.Saldo
                FROM dbo.Reservaciones r WITH (UPDLOCK, HOLDLOCK)
                INNER JOIN dbo.Pagos p ON p.ReservacionId=r.Id
                INNER JOIN dbo.Usuarios u ON u.ClienteId=r.ClienteId
                WHERE r.Id=@reservacion AND u.Id=@usuario
                    AND r.FechaFin >= CONVERT(date, DATEADD(hour,-6,SYSUTCDATETIME()));
                """, conexion, transaccion);
            consultar.Parameters.AddWithValue("@reservacion", datos.ReservacionId);
            consultar.Parameters.AddWithValue("@usuario", usuarioId);
            decimal monto;
            await using (var lector = await consultar.ExecuteReaderAsync(cancellationToken))
            {
                if (!await lector.ReadAsync(cancellationToken))
                {
                    return Rechazar("La reservación ya no admite pagos de anticipo.", 409);
                }
                monto = lector.GetDecimal(1);
                if (lector.GetInt32(0) != 1 || monto <= 0 || monto > lector.GetDecimal(2))
                {
                    return Rechazar("El anticipo ya está cubierto o la reservación cambió. Actualizá los datos.", 409);
                }
            }
            if (monto != datos.MontoEsperado)
            {
                return Rechazar("El anticipo cambió, posiblemente por un abono de recepción. Actualizá y confirmá el monto nuevo.", 409);
            }

            await using var metodo = new SqlCommand("""
                SELECT Id FROM dbo.MetodosPago WITH (HOLDLOCK)
                WHERE Nombre=N'Pago simulado' AND Activo=1;
                """, conexion, transaccion);
            object? metodoId = await metodo.ExecuteScalarAsync(cancellationToken);
            if (metodoId == null)
            {
                return Rechazar("Falta configurar el método de pago simulado.", 503);
            }

            // Reutiliza exactamente el registro, los saldos y la confirmación que utiliza recepción.
            await using var registrar = new SqlCommand("dbo.sp_RegistrarAbono", conexion, transaccion)
            {
                CommandType = CommandType.StoredProcedure
            };
            registrar.Parameters.AddWithValue("@ReservacionId", datos.ReservacionId);
            var parametroMonto = registrar.Parameters.Add("@Monto", SqlDbType.Decimal);
            parametroMonto.Precision = 10;
            parametroMonto.Scale = 2;
            parametroMonto.Value = monto;
            registrar.Parameters.AddWithValue("@MetodoPagoId", Convert.ToInt32(metodoId));
            registrar.Parameters.Add("@Referencia", SqlDbType.NVarChar, 100).Value = referencia;
            registrar.Parameters.AddWithValue("@UsuarioId", usuarioId);
            await registrar.ExecuteNonQueryAsync(cancellationToken);

            await using var auditoria = new SqlCommand("""
                INSERT INTO dbo.Auditoria (UsuarioId, Accion, Entidad, EntidadId, Datos, Resultado, FechaUtc)
                VALUES (@usuario, N'PagarAnticipoSimulado', N'Reservacion', @reservacion,
                    N'Demostración sin cobro real', N'Exito', SYSUTCDATETIME());
                """, conexion, transaccion);
            auditoria.Parameters.AddWithValue("@usuario", usuarioId);
            auditoria.Parameters.AddWithValue("@reservacion", datos.ReservacionId);
            await auditoria.ExecuteNonQueryAsync(cancellationToken);

            var comprobante = await ObtenerComprobanteAsync(conexion, transaccion, referencia, usuarioId, cancellationToken);
            if (comprobante != null)
            {
                comprobante.RecienRegistrado = true;
            }
            await transaccion.CommitAsync(cancellationToken);
            return new Respuesta<TComprobantePagoSimulado> { Data = comprobante };
        }
        catch (SqlException error) when (error.Number is >= 50001 and <= 50004 || error.Number == 1205)
        {
            return Rechazar("No se pudo registrar el anticipo. Actualizá la cuenta y reintentá la misma confirmación.", 409);
        }
        // Si no se hizo Commit, DisposeAsync revierte todas las escrituras.
    }

    private static async Task<TComprobantePagoSimulado?> ObtenerComprobanteAsync(
        SqlConnection conexion,
        SqlTransaction transaccion,
        string referencia,
        int usuarioId,
        CancellationToken cancellationToken)
    {
        await using var comando = new SqlCommand("""
            SELECT a.Id, p.ReservacionId, a.Monto, p.TotalAbonado, p.Saldo,
                r.EstadoReservacionId, a.Estado
            FROM dbo.Abonos a
            INNER JOIN dbo.Pagos p ON p.Id=a.PagoId
            INNER JOIN dbo.Reservaciones r ON r.Id=p.ReservacionId
            INNER JOIN dbo.Usuarios u ON u.ClienteId=r.ClienteId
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
            ReservacionId = lector.GetInt32(1),
            Monto = lector.GetDecimal(2),
            TotalAbonado = lector.GetDecimal(3),
            Saldo = lector.GetDecimal(4),
            EstadoReservacionId = lector.GetInt32(5),
            EstadoAbono = lector.GetString(6)
        };
    }

    private static Respuesta<TComprobantePagoSimulado> Rechazar(string mensaje, int estadoHttp)
    {
        return new Respuesta<TComprobantePagoSimulado>
        {
            Success = false,
            Error = mensaje,
            EstadoHttp = estadoHttp
        };
    }
}
