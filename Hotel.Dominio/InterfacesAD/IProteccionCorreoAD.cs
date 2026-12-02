namespace Hotel.Dominio.InterfacesAD;

public interface IProteccionCorreoAD
{
    string Proteger(string texto);

    string Desproteger(string texto);
}
