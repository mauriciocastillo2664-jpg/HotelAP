using Hotel.Dominio.InterfacesAD;
using System.Globalization;
using System.Security.Cryptography;

namespace Hotel.AccesoDatos.Implementaciones;

public class ContrasenaAD : IContrasenaAD
{
    private const string Algoritmo = "PBKDF2-SHA256";
    private const int Iteraciones = 600000;
    private const int LongitudSal = 16;
    private const int LongitudHash = 32;
    private static readonly byte[] SalFicticia = RandomNumberGenerator.GetBytes(LongitudSal);

    public string GenerarHash(string contrasena)
    {
        ArgumentException.ThrowIfNullOrEmpty(contrasena);

        byte[] sal = RandomNumberGenerator.GetBytes(LongitudSal);
        byte[] hash = Rfc2898DeriveBytes.Pbkdf2(
            contrasena,
            sal,
            Iteraciones,
            HashAlgorithmName.SHA256,
            LongitudHash);

        return string.Join('$',
            Algoritmo,
            Iteraciones.ToString(CultureInfo.InvariantCulture),
            Convert.ToBase64String(sal),
            Convert.ToBase64String(hash));
    }

    public bool Verificar(string hash, string contrasena)
    {
        if (string.IsNullOrEmpty(hash) || string.IsNullOrEmpty(contrasena) || hash.Length > 256)
        {
            return RechazarHashInvalido(contrasena);
        }

        string[] partes = hash.Split('$');
        if (partes.Length != 4 || partes[0] != Algoritmo)
        {
            return RechazarHashInvalido(contrasena);
        }

        bool iteracionesValidas = int.TryParse(
            partes[1], NumberStyles.None, CultureInfo.InvariantCulture, out int iteraciones);
        if (!iteracionesValidas || iteraciones < 100000 || iteraciones > 2000000)
        {
            return RechazarHashInvalido(contrasena);
        }

        try
        {
            byte[] sal = Convert.FromBase64String(partes[2]);
            byte[] hashGuardado = Convert.FromBase64String(partes[3]);
            if (sal.Length != LongitudSal || hashGuardado.Length != LongitudHash)
            {
                return RechazarHashInvalido(contrasena);
            }

            byte[] hashCalculado = Rfc2898DeriveBytes.Pbkdf2(
                contrasena,
                sal,
                iteraciones,
                HashAlgorithmName.SHA256,
                LongitudHash);

            return CryptographicOperations.FixedTimeEquals(hashGuardado, hashCalculado);
        }
        catch (FormatException)
        {
            return RechazarHashInvalido(contrasena);
        }
    }
    private static bool RechazarHashInvalido(string? contrasena)
    {
        // Un usuario inexistente o un hash de seed inválido cuesta lo mismo que una verificación normal.
        byte[] calculado = Rfc2898DeriveBytes.Pbkdf2(
            contrasena ?? string.Empty,
            SalFicticia,
            Iteraciones,
            HashAlgorithmName.SHA256,
            LongitudHash);
        CryptographicOperations.ZeroMemory(calculado);
        return false;
    }
}
