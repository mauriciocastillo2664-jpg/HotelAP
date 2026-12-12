# HotelWeb

This project was generated using [Angular CLI](https://github.com/angular/angular-cli) version 20.0.0.

## Development server

To start a local development server, run:

```bash
ng serve
```

Once the server is running, open your browser and navigate to `http://localhost:4200/`. The application will automatically reload whenever you modify any of the source files.

## Code scaffolding

Angular CLI includes powerful code scaffolding tools. To generate a new component, run:

```bash
ng generate component component-name
```

For a complete list of available schematics (such as `components`, `directives`, or `pipes`), run:

```bash
ng generate --help
```

## Building

To build the project run:

```bash
ng build
```

This will compile your project and store the build artifacts in the `dist/` directory. By default, the production build optimizes your application for performance and speed.

## Running unit tests

To execute unit tests with the [Karma](https://karma-runner.github.io) test runner, use the following command:

```bash
ng test
```

## Running end-to-end tests

For end-to-end (e2e) testing, run:

```bash
ng e2e
```

Angular CLI does not come with an end-to-end testing framework by default. You can choose one that suits your needs.

## Additional Resources

For more information on using the Angular CLI, including detailed command references, visit the [Angular CLI Overview and Command Reference](https://angular.dev/tools/cli) page.

## Avisos, calendario y mesas

Aplicar una vez `Base de datos/NotificacionesCalendarioMesas.sql` después de instalar HotelBD. Es incremental e idempotente: crea Mesas, ReservasMesa, Notificaciones, índices, procedimientos y triggers sin borrar registros. Incluye seis mesas de demostración con capacidades de dos a ocho personas. Ajustar el catálogo Mesas a la distribución real del restaurante antes de usarlo fuera de las pruebas.

Las reservas de mesa funcionan de 08:00 a 22:00, hora de Costa Rica, de treinta a ciento ochenta minutos y hasta noventa días antes. El huésped usa su cliente vinculado, nunca un clienteId enviado por el navegador. Confirmadas y atendidas bloquean la mesa durante el intervalo. La cancelación libera la disponibilidad; el huésped solo cancela sus reservas futuras y el personal con Pedidos.Gestionar administra el día y registra asistencia o inasistencia. Los cambios comprueban RowVersion y requieren motivo. Los reintentos de confirmación conservan solicitudId para no duplicar reservas.

La web del personal tiene Calendario bajo Operación y Reservas de mesas bajo Restaurante. El calendario requiere Reservaciones.Leer y Habitaciones.Leer, consulta hasta treinta y un días y treinta habitaciones por página y respeta el intervalo [entrada,salida). Muestra habitaciones bloqueadas y reservas activas, con acceso a su detalle. Los huéspedes acceden a reservar mesas desde el menú del restaurante de la app.

Los avisos se guardan en SQL junto con los cambios de reservas, pagos, pedidos y mesas. El centro permite consultar páginas y marcar avisos propios como leídos; la API verifica permisos actuales. SignalR anuncia únicamente el Id de un aviso al canal del usuario autenticado, y el contenido se obtiene por API. Usa LongPolling con JWT en la cabecera Authorization, sin tokens en URL y sin exigir WebSockets en IIS. El emisor revisa los avisos pendientes cada cinco segundos. Tras desconexión, la consulta recupera el historial aunque el usuario no estuviera conectado cuando ocurrió el cambio. Si se agotan los reintentos de conexión, usar Reconectar o Actualizar avisos. No son notificaciones push del sistema cuando la app está cerrada.

El servidor conserva su configuración privada de SMTP y JWT fuera del repositorio. Al publicar, permitir los orígenes concretos de desarrollo y https://localhost para Android, incluyendo la cabecera X-SignalR-User-Agent. Las notificaciones y las operaciones de mesas no confirman solicitudes automáticamente al recuperar internet.
