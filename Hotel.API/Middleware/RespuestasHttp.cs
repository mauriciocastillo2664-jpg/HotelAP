using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Mvc;

namespace Hotel.API.Middleware;

public static class RespuestasHttp
{
    public static Task EscribirAsync(StatusCodeContext contexto)
    {
        var http = contexto.HttpContext;
        int estado = http.Response.StatusCode;
        var problema = new ProblemDetails
        {
            Status = estado,
            Instance = http.Request.Path,
            Title = estado switch
            {
                400 => "Solicitud inválida",
                401 => "Autenticación requerida",
                403 => "Acceso denegado",
                404 => "Recurso no encontrado",
                405 => "Método no permitido",
                409 => "Conflicto al guardar los datos",
                _ => "No se pudo completar la solicitud"
            },
            Detail = estado switch
            {
                400 => "Revisá los datos enviados.",
                401 => "Iniciá sesión para continuar.",
                403 => "No tenés permiso para realizar esta acción.",
                404 => "No se encontró el recurso solicitado.",
                409 => "Actualizá los datos antes de volver a intentarlo.",
                _ => "Revisá la solicitud e intentá nuevamente."
            }
        };

        return http.Response.WriteAsJsonAsync(problema, options: null,
            contentType: "application/problem+json", cancellationToken: http.RequestAborted);
    }
}
