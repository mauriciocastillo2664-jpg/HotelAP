using Hotel.Dominio.InterfazLN;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
namespace Hotel.API.Servicios;

[Authorize]
public class NotificacionesHub(IAutorizacionLN autorizacion) : Hub
{
    public override async Task OnConnectedAsync()
    {
        if (!int.TryParse(Context.User?.FindFirst("sub")?.Value, out int usuarioId)
            || !await autorizacion.UsuarioActivoAsync(usuarioId, Context.ConnectionAborted))
        {
            Context.Abort();
            return;
        }
        await Groups.AddToGroupAsync(Context.ConnectionId, Grupo(usuarioId));
        await base.OnConnectedAsync();
    }
    public static string Grupo(int usuarioId)
    {
        return "usuario:" + usuarioId;
    }
}
