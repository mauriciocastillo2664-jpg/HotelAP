using Hotel.Dominio.EntidadesTipadas;

namespace Hotel.Dominio.InterfacesAD;

public interface ITokenAD
{
    bool EstaConfigurado { get; }

    int DiasRefreshToken { get; }

    TAccessToken Emitir(TIdentidadAutenticada identidad, DateTime ahoraUtc);

    string CrearRefreshToken();

    string ObtenerHashRefreshToken(string token);
}
