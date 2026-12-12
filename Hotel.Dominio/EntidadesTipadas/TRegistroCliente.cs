using System.Text.Json.Serialization;

namespace Hotel.Dominio.EntidadesTipadas;

// El registro público no acepta roles, permisos, estados ni identificadores de clientes existentes.
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public class TRegistroCliente
{
    public int TipoIdentificacionId { get; set; }
    public string NumeroIdentificacion { get; set; } = string.Empty;
    public string NombreUsuario { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string Nombres { get; set; } = string.Empty;
    public string Apellidos { get; set; } = string.Empty;
    public string? Telefono { get; set; }
}

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public class TReenviarRegistroCliente
{
    public string Email { get; set; } = string.Empty;
}
