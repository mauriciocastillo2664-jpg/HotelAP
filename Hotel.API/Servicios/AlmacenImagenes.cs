using Hotel.Utilitarios;

namespace Hotel.API.Servicios;

public class AlmacenImagenes
{
	public const long TamanoMaximo = 2 * 1024 * 1024;
	public const string RutaPublica = "/imagenes";

	private readonly string _carpeta;
	private readonly ILogger<AlmacenImagenes> _logger;

	public AlmacenImagenes(IWebHostEnvironment entorno, ILogger<AlmacenImagenes> logger)
	{
		_carpeta = Carpeta(entorno);
		_logger = logger;
	}

	public static string Carpeta(IWebHostEnvironment entorno) => Path.Combine(entorno.ContentRootPath, "Imagenes");

	public async Task<Respuesta<string>> GuardarAsync(IFormFile? archivo, string grupo, CancellationToken cancellationToken)
	{
		if (archivo == null || archivo.Length == 0)
		{
			return Fallar("Seleccione una imagen.");
		}

		if (archivo.Length > TamanoMaximo)
		{
			return Fallar("La imagen no puede pasar de 2 MB.");
		}

		await using var memoria = new MemoryStream();
		await archivo.CopyToAsync(memoria, cancellationToken);
		byte[] contenido = memoria.ToArray();

		// se revisa el contenido y no la extensión, que la pone quien sube el archivo
		string? extension = Extension(contenido);
		if (extension == null)
		{
			return Fallar("La imagen debe ser JPG, PNG o WebP.");
		}

		string carpeta = Path.Combine(_carpeta, grupo);
		Directory.CreateDirectory(carpeta);
		string nombre = $"{Guid.NewGuid():N}{extension}";
		await File.WriteAllBytesAsync(Path.Combine(carpeta, nombre), contenido, cancellationToken);
		_logger.LogInformation("Se guardó la imagen {Grupo}/{Nombre}.", grupo, nombre);

		return new Respuesta<string> { Data = $"{RutaPublica}/{grupo}/{nombre}" };
	}

	private static string? Extension(byte[] contenido)
	{
		if (contenido.Length >= 3 && contenido[0] == 0xFF && contenido[1] == 0xD8 && contenido[2] == 0xFF)
		{
			return ".jpg";
		}

		if (contenido.Length >= 8 && contenido.AsSpan(0, 8).SequenceEqual(new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A }))
		{
			return ".png";
		}

		if (contenido.Length >= 12 && contenido.AsSpan(0, 4).SequenceEqual("RIFF"u8) && contenido.AsSpan(8, 4).SequenceEqual("WEBP"u8))
		{
			return ".webp";
		}

		return null;
	}

	private static Respuesta<string> Fallar(string mensaje) => new()
	{
		Success = false,
		Error = mensaje,
		EstadoHttp = 400
	};
}
