using Hotel.AccesoDatos.Contexto;
using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfacesAD;
using Hotel.Utilitarios;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using System.Data;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace Hotel.AccesoDatos.Implementaciones;

public class PedidoHuespedAD : IPedidoHuespedAD
{
    private readonly string _cadenaConexion;

    public PedidoHuespedAD(HotelContext contexto)
    {
        _cadenaConexion = contexto.Database.GetConnectionString()
            ?? throw new InvalidOperationException("Falta configurar HotelBD.");
    }

    public async Task<Respuesta<int>> CrearAsync(
        TCrearPedido datos,
        IReadOnlyList<TPlatilloCarrito> platillos,
        Guid solicitudId,
        int usuarioId,
        CancellationToken cancellationToken = default)
    {
        string contenido = JsonSerializer.Serialize(new { Pedido = datos, Platillos = platillos });
        string huella = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(contenido)));
        string prefijo = "Solicitud:" + solicitudId.ToString("N") + ";Huella:";
        string identificador = prefijo + huella;

        await using var conexion = new SqlConnection(_cadenaConexion);
        await conexion.OpenAsync(cancellationToken);
        await using var transaccion = (SqlTransaction)await conexion.BeginTransactionAsync(cancellationToken);
        try
        {
            // La clave pertenece al usuario y al intento de confirmación, no a precios enviados por el navegador.
            await using var bloqueo = new SqlCommand("""
                DECLARE @resultado int;
                EXEC @resultado = sys.sp_getapplock @Resource=@recurso,
                    @LockMode=N'Exclusive', @LockOwner=N'Transaction', @LockTimeout=10000;
                SELECT @resultado;
                """, conexion, transaccion);
            bloqueo.Parameters.AddWithValue("@recurso", $"HotelAP.PedidoCarrito:{usuarioId}:{solicitudId:N}");
            if (Convert.ToInt32(await bloqueo.ExecuteScalarAsync(cancellationToken)) < 0)
            {
                return Rechazar("Hay otra confirmación en proceso. Vuelva a intentar con el mismo carrito.", 409);
            }

            await using var autorizacion = new SqlCommand("""
                SELECT COUNT(*) FROM dbo.Usuarios u WITH (HOLDLOCK)
                INNER JOIN dbo.EstadosUsuario eu ON eu.Id=u.EstadoUsuarioId
                INNER JOIN dbo.Clientes c WITH (HOLDLOCK) ON c.Id=u.ClienteId
                INNER JOIN dbo.EstadosUsuario ec ON ec.Id=c.EstadoUsuarioId
                WHERE u.Id=@usuario AND c.Id=@cliente AND eu.PermiteAcceso=1 AND ec.PermiteAcceso=1
                    AND EXISTS (
                        SELECT 1 FROM dbo.UsuarioRoles ur WITH (HOLDLOCK)
                        INNER JOIN dbo.RolPermisos rp WITH (HOLDLOCK) ON rp.RolId=ur.RolId
                        INNER JOIN dbo.Permisos p ON p.Id=rp.PermisoId
                        WHERE ur.UsuarioId=u.Id AND p.Codigo=N'Pedidos.Propios');
                """, conexion, transaccion);
            autorizacion.Parameters.AddWithValue("@usuario", usuarioId);
            autorizacion.Parameters.AddWithValue("@cliente", datos.ClienteId);
            if (Convert.ToInt32(await autorizacion.ExecuteScalarAsync(cancellationToken)) != 1)
            {
                return Rechazar("Su cuenta ya no tiene permiso para crear este pedido.", 403);
            }

            await using var existente = new SqlCommand("""
                SELECT TOP (1) EntidadId, Datos FROM dbo.Auditoria
                WHERE UsuarioId=@usuario AND Accion=N'CrearPedidoCarrito'
                    AND Entidad=N'PedidoRestaurante' AND Datos LIKE @prefijo + N'%';
                """, conexion, transaccion);
            existente.Parameters.AddWithValue("@usuario", usuarioId);
            existente.Parameters.AddWithValue("@prefijo", prefijo);
            await using (var lector = await existente.ExecuteReaderAsync(cancellationToken))
            {
                if (await lector.ReadAsync(cancellationToken))
                {
                    if (lector.GetString(1) != identificador)
                    {
                        return Rechazar("Esta confirmación ya se utilizó con otros datos. Revise sus pedidos.", 409);
                    }
                    return new Respuesta<int> { Data = lector.GetInt32(0) };
                }
            }

            DateTime ahoraHotel = DateTimeOffset.UtcNow.ToOffset(TimeSpan.FromHours(-6)).DateTime;
            if (datos.FechaHoraDeseada.HasValue && datos.FechaHoraDeseada.Value < ahoraHotel)
            {
                return Rechazar("La fecha y hora deseadas no pueden estar en el pasado.", 400);
            }

            if (datos.CargarAHabitacion || datos.Modalidad == "RoomService")
            {
                await using var estadia = new SqlCommand("""
                    SELECT TOP (1) r.Id FROM dbo.Reservaciones r WITH (HOLDLOCK)
                    INNER JOIN dbo.Estadias e WITH (HOLDLOCK) ON e.ReservacionId=r.Id
                    WHERE r.ClienteId=@cliente AND r.EstadoReservacionId=3
                        AND e.CheckOutReal IS NULL AND e.CheckInReal<=GETDATE();
                    """, conexion, transaccion);
                estadia.Parameters.AddWithValue("@cliente", datos.ClienteId);
                if (await estadia.ExecuteScalarAsync(cancellationToken) == null)
                {
                    return Rechazar("El servicio o cargo a habitación requiere una estadía activa con check-in registrado.", 400);
                }
            }

            // Mantener los precios, categorías y la disponibilidad estables hasta confirmar todo el pedido.
            foreach (var platillo in platillos)
            {
                await using var consulta = new SqlCommand("""
                    SELECT pl.Id FROM dbo.Platillos pl WITH (HOLDLOCK)
                    INNER JOIN dbo.CategoriasPlatillo c WITH (HOLDLOCK) ON c.Id=pl.CategoriaId
                    WHERE pl.Id=@platillo AND pl.Activo=1 AND pl.Disponible=1 AND c.Activo=1;
                    """, conexion, transaccion);
                consulta.Parameters.AddWithValue("@platillo", platillo.PlatilloId);
                if (await consulta.ExecuteScalarAsync(cancellationToken) == null)
                {
                    return Rechazar("Uno de los platillos ya no está disponible. Actualice el menú y revise su carrito.", 400);
                }
            }

            await using var crear = new SqlCommand("dbo.sp_CrearPedido", conexion, transaccion)
            {
                CommandType = CommandType.StoredProcedure
            };
            crear.Parameters.Add("@EsperarTodoIncluido", SqlDbType.Bit).Value = datos.EsperarTodoIncluido;
            crear.Parameters.Add("@ClienteId", SqlDbType.Int).Value = datos.ClienteId;
            crear.Parameters.Add("@Modalidad", SqlDbType.NVarChar, 20).Value = datos.Modalidad;
            crear.Parameters.Add("@CargarAHabitacion", SqlDbType.Bit).Value = datos.CargarAHabitacion;
            crear.Parameters.Add("@FechaHoraDeseada", SqlDbType.DateTime).Value = (object?)datos.FechaHoraDeseada ?? DBNull.Value;
            crear.Parameters.Add("@Instrucciones", SqlDbType.NVarChar, 300).Value = (object?)datos.Instrucciones ?? DBNull.Value;
            crear.Parameters.Add("@CodigoDescuento", SqlDbType.NVarChar, 20).Value = (object?)datos.CodigoDescuento ?? DBNull.Value;
            crear.Parameters.Add("@UsuarioId", SqlDbType.Int).Value = usuarioId;
            int pedidoId = Convert.ToInt32(await crear.ExecuteScalarAsync(cancellationToken));

            foreach (var platillo in platillos)
            {
                await using var agregar = new SqlCommand("dbo.sp_AgregarPlatilloPedido", conexion, transaccion)
                {
                    CommandType = CommandType.StoredProcedure
                };
                agregar.Parameters.Add("@PedidoId", SqlDbType.Int).Value = pedidoId;
                agregar.Parameters.Add("@PlatilloId", SqlDbType.Int).Value = platillo.PlatilloId;
                agregar.Parameters.Add("@Cantidad", SqlDbType.Int).Value = platillo.Cantidad;
                await agregar.ExecuteNonQueryAsync(cancellationToken);
            }

            // El carrito ya está completo. Se emite una sola factura, conservando cada precio.
            await using var facturar = new SqlCommand("""
                IF EXISTS (SELECT 1 FROM dbo.PedidosRestaurante WHERE Id=@pedido AND TodoIncluido=1)
                    EXEC dbo.sp_FacturarPedidoTodoIncluido @PedidoId=@pedido, @UsuarioId=@usuario;
                """, conexion, transaccion);
            facturar.Parameters.AddWithValue("@pedido", pedidoId);
            facturar.Parameters.AddWithValue("@usuario", usuarioId);
            await facturar.ExecuteNonQueryAsync(cancellationToken);

            await using var auditoria = new SqlCommand("""
                INSERT INTO dbo.Auditoria (UsuarioId, Accion, Entidad, EntidadId, Datos, Resultado, FechaUtc)
                VALUES (@usuario, N'CrearPedidoCarrito', N'PedidoRestaurante', @pedido, @datos, N'Exito', SYSUTCDATETIME());
                """, conexion, transaccion);
            auditoria.Parameters.AddWithValue("@usuario", usuarioId);
            auditoria.Parameters.AddWithValue("@pedido", pedidoId);
            auditoria.Parameters.AddWithValue("@datos", identificador);
            await auditoria.ExecuteNonQueryAsync(cancellationToken);
            await transaccion.CommitAsync(cancellationToken);
            return new Respuesta<int> { Data = pedidoId };
        }
        catch (SqlException error) when (error.Number is >= 50001 and <= 50004 or 1205)
        {
            return Rechazar("No se pudo confirmar el pedido. Revise el descuento y que tengas una estadía activa para el servicio o cargo a habitación.",
                error.Number is 50002 or 1205 ? 409 : 400);
        }
        // DisposeAsync revierte todas las escrituras si no se confirmó la transacción.
    }

    private static Respuesta<int> Rechazar(string mensaje, int estadoHttp)
    {
        return new Respuesta<int> { Success = false, Error = mensaje, EstadoHttp = estadoHttp };
    }
}
