namespace Hotel.Dominio.InterfacesAD;

public interface IContrasenaAD
{
    string GenerarHash(string contrasena);

    bool Verificar(string hash, string contrasena);
}
