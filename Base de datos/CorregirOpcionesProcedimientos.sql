SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

USE HotelBD;
GO

-- Corrige las opciones persistidas sin reemplazar la lógica de los procedimientos.
-- Se puede volver a ejecutar: solamente procesa aquellos con opciones incorrectas.
SET NOCOUNT ON;
SET XACT_ABORT ON;

DECLARE @Nombre NVARCHAR(517);
DECLARE @Definicion NVARCHAR(MAX);
DECLARE @Posicion INT;
DECLARE @Encabezado NVARCHAR(MAX);
DECLARE @Corregidos INT = 0;

DECLARE Procedimientos CURSOR LOCAL FAST_FORWARD FOR
    SELECT QUOTENAME(s.name) + N'.' + QUOTENAME(p.name), m.definition
    FROM sys.procedures p
    JOIN sys.schemas s ON s.schema_id = p.schema_id
    JOIN sys.sql_modules m ON m.object_id = p.object_id
    WHERE p.is_ms_shipped = 0
      AND p.type = 'P'
      AND (m.uses_quoted_identifier = 0 OR m.uses_ansi_nulls = 0)
    ORDER BY p.name;

BEGIN TRY
    BEGIN TRANSACTION;
    OPEN Procedimientos;
    FETCH NEXT FROM Procedimientos INTO @Nombre, @Definicion;

    WHILE @@FETCH_STATUS = 0
    BEGIN
        -- SQL Server puede conservar CREATE OR ALTER como CREATE seguido de espacios.
        SET @Posicion = CHARINDEX(N'PROCEDURE', UPPER(@Definicion));
        IF @Definicion IS NULL OR @Posicion = 0
            THROW 50001, 'No se pudo leer la definición de un procedimiento. No se aplicaron cambios.', 1;

        SET @Encabezado = UPPER(LEFT(@Definicion, @Posicion - 1));
        SET @Encabezado = REPLACE(REPLACE(REPLACE(REPLACE(
            @Encabezado, N' ', N''), CHAR(9), N''), CHAR(10), N''), CHAR(13), N'');

        IF @Encabezado NOT IN (N'CREATE', N'CREATEORALTER', N'ALTER')
            THROW 50001, 'El encabezado no permite una corrección automática. No se aplicaron cambios.', 1;

        SET @Definicion = N'ALTER ' + SUBSTRING(@Definicion, @Posicion, LEN(@Definicion));
        EXEC sys.sp_executesql @Definicion;
        SET @Corregidos += 1;
        FETCH NEXT FROM Procedimientos INTO @Nombre, @Definicion;
    END;

    CLOSE Procedimientos;
    DEALLOCATE Procedimientos;
    COMMIT TRANSACTION;
    SELECT @Corregidos AS ProcedimientosCorregidos;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0
        ROLLBACK TRANSACTION;
    IF CURSOR_STATUS('local', 'Procedimientos') >= 0
        CLOSE Procedimientos;
    IF CURSOR_STATUS('local', 'Procedimientos') >= -1
        DEALLOCATE Procedimientos;
    THROW;
END CATCH;
GO
