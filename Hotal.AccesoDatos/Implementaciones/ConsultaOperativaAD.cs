using Hotel.AccesoDatos.Contexto;
using Hotel.Utilitarios;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using System.Data;
using System.Text.Json;
namespace Hotel.AccesoDatos.Implementaciones;

public abstract class ConsultaOperativaAD
{
    private readonly string _cadena;
    protected ConsultaOperativaAD(HotelContext contexto)
    {
        _cadena = contexto.Database.GetConnectionString()
            ?? throw new InvalidOperationException("Falta configurar HotelBD.");
    }
    protected async Task<Respuesta<T>> EjecutarAsync<T>(string sql, bool procedimiento,
        CancellationToken cancellationToken, params SqlParameter[] parametros)
    {
        try
        {
            await using var conexion = new SqlConnection(_cadena);
            await conexion.OpenAsync(cancellationToken);
            // Encapsular FOR JSON devuelve un solo NVARCHAR(MAX), incluso cuando la lista está vacía o es larga.
            if (!procedimiento && !typeof(T).IsValueType)
            {
                sql = "SELECT (" + sql.Trim().TrimEnd(';') + ");";
            }
            await using var comando = new SqlCommand(sql, conexion);
            comando.CommandType = procedimiento ? CommandType.StoredProcedure : CommandType.Text;
            comando.Parameters.AddRange(parametros);
            object? valor = await comando.ExecuteScalarAsync(cancellationToken);
            T? datos;
            if (valor is null or DBNull)
            {
                datos = typeof(T).IsValueType ? default : Activator.CreateInstance<T>();
            }
            else if (valor is string texto)
            {
                datos = JsonSerializer.Deserialize<T>(texto, new JsonSerializerOptions { PropertyNameCaseInsensitive = true });
            }
            else
            {
                datos = (T?)Convert.ChangeType(valor, typeof(T));
            }
            return new Respuesta<T> { Data = datos! };
        }
        catch (SqlException error) when (error.Number is >= 50001 and <= 50005 || error.Number is 208 or 1205)
        {
            int estado = error.Number switch { 50002 or 1205 => 409, 50004 => 404, 50005 => 403, 208 => 503, _ => 400 };
            return new Respuesta<T>
            {
                Success = false,
                EstadoHttp = estado,
                Error = error.Number == 208 ? "Esta función todavía no está disponible en el servidor. Contacte a la administración."
                    : error.Number == 1205 ? "Otra operación cambió estos datos. Actualice y reintente." : error.Message
            };
        }
    }
    protected static SqlParameter Parametro(string nombre, object? valor)
    {
        return new SqlParameter(nombre, valor ?? DBNull.Value);
    }
}
