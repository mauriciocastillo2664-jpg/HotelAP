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
                400 => "Revise los datos enviados.",
                401 => "Inicie sesión para continuar.",
                403 => "No tiene permiso para realizar esta acción.",
                404 => "No se encontró el recurso solicitado.",
                409 => "Actualice los datos antes de volver a intentarlo.",
                _ => "Revise la solicitud e intente nuevamente."
            }
        };

        return http.Response.WriteAsJsonAsync(problema, options: null,
            contentType: "application/problem+json", cancellationToken: http.RequestAborted);
    }
}
