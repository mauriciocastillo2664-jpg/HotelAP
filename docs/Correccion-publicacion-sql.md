# Corrección de opciones SQL al publicar

## Causa

SQLCMD puede abrir la conexión con QUOTED_IDENTIFIER desactivado. Las migraciones que no lo activaban guardaron esa opción en once procedimientos. Al reservar, SQL Server rechazaba el INSERT por los índices filtrados y la API respondía 500.

Todos los archivos SQL del proyecto declaran ahora QUOTED_IDENTIFIER ON y ANSI_NULLS ON. Las opciones deben establecerse antes de crear o modificar un procedimiento; activarlas únicamente dentro de su cuerpo no corrige sus metadatos.

## Actualizar una base existente

1. Respaldar HotelBD y comprobar el respaldo con RESTORE VERIFYONLY.
2. Ejecutar `Base de datos/CorregirOpcionesProcedimientos.sql` sobre HotelBD.
3. Comprobar que no queden módulos con las opciones incorrectas:

```sql
SELECT OBJECT_SCHEMA_NAME(object_id) AS Esquema,
       OBJECT_NAME(object_id) AS Nombre,
       uses_quoted_identifier,
       uses_ansi_nulls
FROM sys.sql_modules
WHERE uses_quoted_identifier = 0 OR uses_ansi_nulls = 0;
```

El resultado debe estar vacío. La reparación conserva el cuerpo actual, identificador y permisos de cada procedimiento; no vuelve a instalar versiones anteriores de las migraciones. Se ejecuta en una transacción y puede repetirse. No modifica reservas, cobros, huéspedes ni tarifas. No requiere cambiar las webs, reinstalar el APK o publicar nuevamente la API.

Para futuras publicaciones con SQLCMD, mantener `-b`, indicar la codificación UTF-8 con `-f 65001` y usar también `-I`. Los scripts declaran las opciones explícitamente para funcionar incluso si se omite `-I`.

## Verificación realizada

En una base temporal independiente se instalaron el esquema y las migraciones usando SQLCMD sin `-I`, desactivando QUOTED_IDENTIFIER antes de cada archivo. Sus procedimientos quedaron con las opciones correctas.

Luego se reprodujo la publicación anterior: once procedimientos con QUOTED_IDENTIFIER desactivado y un intento de reserva con todo incluido que respondió 500 sin dejar registros parciales. Tras aplicar la reparación dos veces, pasaron 68 comprobaciones: reserva con todo incluido, anticipo, reserva normal, acompañantes, permisos, versiones concurrentes y check-in. Se usaron cuentas y correo de prueba; no se crearon reservas de prueba en HotelBD.

En HotelBD se verificó el respaldo antes de corregir los once procedimientos. Se compararon las definiciones y los permisos antes y después; quedaron conservados y no permanecieron módulos con opciones incorrectas.
