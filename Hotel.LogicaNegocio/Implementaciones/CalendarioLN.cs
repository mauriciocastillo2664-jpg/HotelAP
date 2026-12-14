using Hotel.Dominio.EntidadesTipadas;
using Hotel.Dominio.InterfacesAD;
using Hotel.Dominio.InterfazLN;
using Hotel.Utilitarios;
namespace Hotel.LogicaNegocio.Implementaciones;

public class CalendarioLN : ICalendarioLN
{
    private readonly ICalendarioAD _datos;
    private readonly IAutorizacionLN _autorizacion;
    public CalendarioLN(ICalendarioAD datos,IAutorizacionLN autorizacion)
    {
        _datos=datos;
        _autorizacion=autorizacion;
    }
    public async Task<Respuesta<TCalendarioHotel>> ConsultarAsync(DateOnly inicio,DateOnly fin,int pagina,int? tipoId,int usuarioId,CancellationToken cancellationToken)
    {
        if (!await _autorizacion.TienePermisoAsync(usuarioId,"Reservaciones.Leer",cancellationToken)
            || !await _autorizacion.TienePermisoAsync(usuarioId,"Habitaciones.Leer",cancellationToken))
            return Error<TCalendarioHotel>("No tiene permiso para ver el calendario del hotel.",403);
        if (fin<=inicio || fin.DayNumber-inicio.DayNumber>31 || pagina<1 || pagina>100000 || tipoId<=0)
            return Error<TCalendarioHotel>("Consulte de 1 a 31 días y una página válida.",400);
        return await _datos.ConsultarAsync(inicio,fin,pagina,tipoId,usuarioId,cancellationToken);
    }
    private static Respuesta<T> Error<T>(string mensaje,int estado)
    {
        return new Respuesta<T>
        {
            Success = false,
            Error = mensaje,
            EstadoHttp = estado
        };
    }
}
