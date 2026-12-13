using Hotel.AccesoDatos.Contexto;
using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfacesAD;
using Hotel.Utilitarios;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using System.Data;
using System.Text.Json;

namespace Hotel.AccesoDatos.Implementaciones;

public class HuespedReservacionAD : IHuespedReservacionAD
{
    private readonly string _cadenaConexion;

    public HuespedReservacionAD(HotelContext contexto)
    {
        _cadenaConexion = contexto.Database.GetConnectionString()
            ?? throw new InvalidOperationException("Falta configurar HotelBD.");
    }

    public async Task<Respuesta<bool>> GuardarAsync(
        int reservacionId,
        TGuardarAcompanantes datos,
        int usuarioId,
        CancellationToken cancellationToken = default)
    {
        await using var conexion = new SqlConnection(_cadenaConexion);
        await conexion.OpenAsync(cancellationToken);
        await using var comando = new SqlCommand("dbo.sp_GuardarAcompanantes", conexion)
        {
            CommandType = CommandType.StoredProcedure
        };
        comando.Parameters.Add("@ReservacionId", SqlDbType.Int).Value = reservacionId;
        comando.Parameters.Add("@UsuarioId", SqlDbType.Int).Value = usuarioId;
        comando.Parameters.Add("@Version", SqlDbType.VarBinary, 8).Value = datos.RowVersion;
        comando.Parameters.Add("@Acompanantes", SqlDbType.NVarChar, -1).Value = JsonSerializer.Serialize(datos.Acompanantes);
        try
        {
            await comando.ExecuteScalarAsync(cancellationToken);
            return new Respuesta<bool> { Data = true };
        }
        catch (SqlException error) when (error.Number is >= 50001 and <= 50005 or 1205)
        {
            return new Respuesta<bool>
            {
                Success = false,
                EstadoHttp = error.Number switch { 50002 or 1205 => 409, 50004 => 404, 50005 => 403, _ => 400 },
                Error = error.Number == 1205 ? "Otra operación cambió la reserva. Recargue los datos y vuelva a guardar." : error.Message
            };
        }
    }
}
