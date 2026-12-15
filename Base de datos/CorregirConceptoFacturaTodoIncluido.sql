SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF DB_NAME() <> N'HotelBD'
    THROW 50001, 'Ejecute esta corrección en HotelBD.', 1;

BEGIN TRY
    BEGIN TRANSACTION;

    DECLARE @Tabla INT = OBJECT_ID(N'dbo.FacturaDetalles', N'U');
    DECLARE @Columna INT = COLUMNPROPERTY(@Tabla, N'TipoConcepto', 'ColumnId');
    IF @Columna IS NULL
        THROW 50001, 'No se encontró FacturaDetalles.TipoConcepto.', 1;

    -- Nombre generado para el CHECK anterior en la instalación afectada.
    IF EXISTS (SELECT 1 FROM sys.check_constraints
        WHERE parent_object_id = @Tabla AND name = N'CK__FacturaDe__TipoC__2DB1C7EE')
        ALTER TABLE dbo.FacturaDetalles DROP CONSTRAINT CK__FacturaDe__TipoC__2DB1C7EE;

    IF EXISTS (SELECT 1 FROM sys.check_constraints
        WHERE parent_object_id = @Tabla AND name = N'CK_FacturaDetalles_Tipo')
        ALTER TABLE dbo.FacturaDetalles DROP CONSTRAINT CK_FacturaDetalles_Tipo;

    ALTER TABLE dbo.FacturaDetalles WITH CHECK ADD CONSTRAINT CK_FacturaDetalles_Tipo
        CHECK (TipoConcepto IN (N'Hospedaje', N'CargoAdicional', N'Restaurante', N'Recargo', N'Ajuste', N'Descuento'));

    COMMIT TRANSACTION;

    SELECT name AS Restriccion, definition AS Definicion, is_not_trusted AS SinValidar
    FROM sys.check_constraints
    WHERE parent_object_id = @Tabla AND name = N'CK_FacturaDetalles_Tipo';
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
