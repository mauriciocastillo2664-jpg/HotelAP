using System.Text.Json.Serialization;

namespace Hotel.Dominio.EntidadesTipadas;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public class TAceptarInvitacion
{
    public string Token { get; set; } = string.Empty;

    public string NuevaContrasena { get; set; } = string.Empty;
}
