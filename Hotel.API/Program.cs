using Microsoft.AspNetCore.DataProtection;
using Hotel.API.Servicios;
using Hotel.API.Configuracion;
using Microsoft.AspNetCore.RateLimiting;
using System.Threading.RateLimiting;
using Hotel.AccesoDatos.Contexto;
using Hotel.AccesoDatos.Implementaciones;
using Hotel.API.Middleware;
using Hotel.Dominio.InterfacesAD;
using Hotel.Dominio.DTO;
using Hotel.Dominio.InterfazLN;
using Hotel.LogicaNegocio;
using Hotel.LogicaNegocio.Configuracion;
using Hotel.LogicaNegocio.Implementaciones;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using System.Text;
using Microsoft.Extensions.FileProviders;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddDbContext<HotelContext>(options =>
{
    var connectionString = builder.Configuration.GetConnectionString("DefaultConnection")
        ?? throw new InvalidOperationException("Falta configurar ConnectionStrings:DefaultConnection.");

    options.UseSqlServer(connectionString);
});

builder.Services.AddAutoMapper(cfg => { }, typeof(AutoMapperProfile).Assembly);

builder.Services.AddScoped<IUnidadTrabajoEF, UnidadTrabajoEF>();
builder.Services.AddScoped<INotificacionesAD, NotificacionesAD>();
builder.Services.AddScoped<INotificacionesLN, NotificacionesLN>();
builder.Services.AddScoped<IReportesPeriodoAD, ReportesPeriodoAD>();
builder.Services.AddScoped<IReportesPeriodoLN, ReportesPeriodoLN>();
builder.Services.AddSingleton<ExportadorReporteExcel>();
builder.Services.AddScoped<ICalendarioAD, CalendarioAD>();
builder.Services.AddScoped<ICalendarioLN, CalendarioLN>();
builder.Services.AddScoped<IMesasAD, MesasAD>();
builder.Services.AddScoped<IMesasLN, MesasLN>();
builder.Services.AddSignalR();
builder.Services.AddHostedService<EmisionNotificacionesService>();
builder.Services.AddHostedService<ReservasAusentesService>();
builder.Services.AddScoped<IMenuHuespedLN, MenuHuespedLN>();
builder.Services.AddSingleton(new PagosSimuladosConfiguracion
{
    Habilitado = builder.Configuration.GetValue<bool>("PagosSimulados:Habilitado")
});
builder.Services.AddScoped<IPagoSimuladoAD, PagoSimuladoAD>();
builder.Services.AddScoped<IHuespedReservacionAD, HuespedReservacionAD>();
builder.Services.AddScoped<IPagoSimuladoLN, PagoSimuladoLN>();
builder.Services.AddScoped<ICatalogoHabitacionesAD, CatalogoHabitacionesAD>();
builder.Services.AddScoped<ICatalogoHabitacionesLN, CatalogoHabitacionesLN>();
builder.Services.AddScoped<ITipoHabitacionLN, TipoHabitacionLN>();
builder.Services.AddScoped<ICategoriaPlatilloLN, CategoriaPlatilloLN>();
builder.Services.AgregarCatalogosLN();
builder.Services.AgregarSeguridadLN();
builder.Services.AddHospedajeLogicaNegocio();
builder.Services.AddRestauranteFinanzasLogicaNegocio();
builder.Services.AddScoped<IHospedajeAD, HospedajeAD>();
builder.Services.AddScoped<IEstadoOperativoAD, EstadoOperativoAD>();
builder.Services.AddSingleton<IContrasenaAD, ContrasenaAD>();
builder.Services.AddSingleton<ITokenAD, TokenAD>();
builder.Services.AddScoped<IAutenticacionAD, AutenticacionAD>();
builder.Services.AddScoped<IAutenticacionLN, AutenticacionLN>();
builder.Services.AddScoped<ICuentaAD, CuentaAD>();
builder.Services.AddScoped<IPerfilLN, PerfilLN>();
builder.Services.AddDataProtection().SetApplicationName("HotelAP");
builder.Services.AddSingleton<IProteccionCorreoAD, ProteccionCorreoAD>();
builder.Services.AddSingleton<IEnvioCorreoAD, CorreoSmtpAD>();
builder.Services.AddScoped<IContrasenaCuentaAD, ContrasenaCuentaAD>();
builder.Services.AddScoped<IContrasenaCuentaLN, ContrasenaCuentaLN>();
builder.Services.AddScoped<IInvitacionCuentaAD, InvitacionCuentaAD>();
builder.Services.AddScoped<IInvitacionCuentaLN, InvitacionCuentaLN>();
builder.Services.AddScoped<IRegistroClienteAD, RegistroClienteAD>();
builder.Services.AddScoped<IRegistroClienteLN, RegistroClienteLN>();
builder.Services.AddHostedService<EnvioCorreosService>();
builder.Services.AgregarCorsWeb(builder.Configuration);
builder.Services.AddScoped<IRestauranteFinanzasAD, RestauranteFinanzasAD>();
builder.Services.AddScoped<IPedidoHuespedAD, PedidoHuespedAD>();
builder.Services.AddScoped<IPedidoHuespedLN, PedidoHuespedLN>();
builder.Services.AddSingleton<AlmacenImagenes>();

var issuer = builder.Configuration["Jwt:Issuer"];
var audience = builder.Configuration["Jwt:Audience"];
var signingKey = builder.Configuration["Jwt:Key"];
var jwtConfigured = !string.IsNullOrWhiteSpace(issuer)
    && !string.IsNullOrWhiteSpace(audience)
    && !string.IsNullOrWhiteSpace(signingKey)
    && Encoding.UTF8.GetByteCount(signingKey) >= 32;

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.IncludeErrorDetails = false;
        options.MapInboundClaims = false;
        options.TokenValidationParameters = new TokenValidationParameters
        {
            RoleClaimType = "role",
            NameClaimType = "sub",
            ValidateIssuer = true,
            ValidIssuer = issuer,
            ValidateAudience = true,
            ValidAudience = audience,
            ValidateLifetime = true,
            RequireExpirationTime = true,
            RequireSignedTokens = true,
            ValidateIssuerSigningKey = true,
            ValidAlgorithms = new[] { SecurityAlgorithms.HmacSha256 },
            ClockSkew = TimeSpan.FromSeconds(30)
        };

        if (jwtConfigured)
        {
            options.TokenValidationParameters.IssuerSigningKey =
                new SymmetricSecurityKey(Encoding.UTF8.GetBytes(signingKey!));
        }

        options.Events = new JwtBearerEvents
        {
            OnMessageReceived = context =>
            {
                if (!jwtConfigured)
                {
                    context.Fail("La autenticación todavía requiere configuración del servidor.");
                }

                return Task.CompletedTask;
            },
            OnTokenValidated = ValidacionCuentaJwt.ValidarAsync
        };
    });

builder.Services.AddAuthorization(options =>
{
    options.AddPolicy("Habitaciones.Editar", policy =>
    {
        policy.RequireAuthenticatedUser();
        policy.RequireClaim("permission", "Habitaciones.Editar");
    });

    options.AddPolicy("Menu.Editar", policy =>
    {
        policy.RequireAuthenticatedUser();
        policy.RequireClaim("permission", "Menu.Editar");
    });

    // ver el menú no es editarlo: lo necesitan quienes piden, cocina y el cliente en la app
    options.AddPolicy("Menu.Ver", policy =>
    {
        policy.RequireAuthenticatedUser();
        policy.RequireClaim("permission", "Menu.Editar", "Pedidos.Crear", "Pedidos.Gestionar", "Pedidos.Propios");
    });

    options.AddPolicy("Clientes.Leer", policy =>
    {
        policy.RequireAuthenticatedUser();
        policy.RequireClaim("permission", "Clientes.Leer");
    });

    options.AddPolicy("Clientes.Editar", policy =>
    {
        policy.RequireAuthenticatedUser();
        policy.RequireClaim("permission", "Clientes.Editar");
    });


    options.AddPolicy("Habitaciones.CambiarEstado", policy =>
    {
        policy.RequireAuthenticatedUser();
        policy.RequireClaim("permission", "Habitaciones.CambiarEstado");
    });

    options.AddPolicy("Parametros.Editar", policy =>
    {
        policy.RequireAuthenticatedUser();
        policy.RequireClaim("permission", "Parametros.Editar");
    });

    options.AddPolicy("Usuarios.Gestionar", policy =>
    {
        policy.RequireAuthenticatedUser();
        policy.RequireClaim("permission", "Usuarios.Gestionar");
    });

    options.AddPolicy("Auditoria.Ver", policy =>
    {
        policy.RequireAuthenticatedUser();
        policy.RequireClaim("permission", "Auditoria.Ver");
    });

    options.AddPolicy("Descuentos.Gestionar", policy =>
    {
        policy.RequireAuthenticatedUser();
        policy.RequireClaim("permission", "Descuentos.Gestionar");
    });
    options.AddPolicy("Habitaciones.Historial", policy =>
    {
        policy.RequireAuthenticatedUser();
        policy.RequireClaim("permission", "Habitaciones.CambiarEstado", "Auditoria.Ver");
    });
});

int solicitudesPorMinuto = Math.Clamp(
    builder.Configuration.GetValue<int?>("Autenticacion:SolicitudesPorMinuto") ?? 30,
    1,
    120);

builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddPolicy("autenticacion", contexto =>
    {
        string direccion = contexto.Connection.RemoteIpAddress?.ToString() ?? "desconocida";
        return RateLimitPartition.GetFixedWindowLimiter(direccion, _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = solicitudesPorMinuto,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0,
            AutoReplenishment = true
        });
    });

    options.OnRejected = async (contexto, cancellationToken) =>
    {
        contexto.HttpContext.Response.Headers.CacheControl = "no-store";
        await contexto.HttpContext.Response.WriteAsJsonAsync(new Microsoft.AspNetCore.Mvc.ProblemDetails
        {
            Status = StatusCodes.Status429TooManyRequests,
            Title = "Demasiadas solicitudes",
            Detail = "Espere un minuto antes de volver a intentar."
        }, cancellationToken);
    };
});
builder.Services.AddControllers(options => options.Conventions.Add(new RutasVersionUno()));
builder.Services.AddOpenApi();




var app = builder.Build();

app.UseMiddleware<ExcepcionesMiddleware>();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
    app.UseSwaggerUI(options =>
    {
        options.SwaggerEndpoint("/openapi/v1.json", "HotelAP API v1");
    });
}

app.UseCors(CorsConfiguracion.NombrePolitica);
app.UseHttpsRedirection();

// imágenes subidas desde la web (platillos)
string carpetaImagenes = AlmacenImagenes.Carpeta(app.Environment);
Directory.CreateDirectory(carpetaImagenes);
app.UseStaticFiles(new StaticFileOptions
{
    FileProvider = new PhysicalFileProvider(carpetaImagenes),
    RequestPath = AlmacenImagenes.RutaPublica,
    OnPrepareResponse = contexto => contexto.Context.Response.Headers.XContentTypeOptions = "nosniff"
});
app.UseStatusCodePages(RespuestasHttp.EscribirAsync);
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();
app.MapHub<NotificacionesHub>("/hubs/notificaciones", opciones =>
{
    opciones.Transports = Microsoft.AspNetCore.Http.Connections.HttpTransportType.LongPolling;
    opciones.CloseOnAuthenticationExpiration = true;
    opciones.LongPolling.PollTimeout = TimeSpan.FromSeconds(15);
});
if (args.Length == 2 && args[0] == "--configurar-contrasena")
{
    if (!app.Environment.IsDevelopment())
    {
        throw new InvalidOperationException("La configuración interactiva está habilitada únicamente en Desarrollo.");
    }

    await ConfigurarContrasenaDesarrollo.EjecutarAsync(app.Services, args[1]);
    return;
}


app.Run();
