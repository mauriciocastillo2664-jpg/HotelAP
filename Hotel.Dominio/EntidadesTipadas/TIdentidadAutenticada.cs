namespace Hotel.Dominio.EntidadesTipadas;

public class TIdentidadAutenticada
{
    public int Id { get; set; }

    public string NombreUsuario { get; set; } = string.Empty;

    public string Email { get; set; } = string.Empty;

    public string Nombres { get; set; } = string.Empty;

    public string Apellidos { get; set; } = string.Empty;

    public int? ClienteId { get; set; }

    public List<string> Roles { get; set; } = new();

    public List<string> Permisos { get; set; } = new();
}
