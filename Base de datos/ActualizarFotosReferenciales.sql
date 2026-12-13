SET ANSI_NULLS ON;
GO

SET QUOTED_IDENTIFIER ON;
SET XACT_ABORT ON;
BEGIN TRANSACTION;
UPDATE dbo.HabitacionFotos SET Url = N'/assets/habitaciones/referenciales/simple.png', Descripcion = N'Imagen referencial de habitación' WHERE Url = N'/assets/habitaciones/simple.jpg';
UPDATE dbo.HabitacionFotos SET Url = N'/assets/habitaciones/referenciales/bano.png', Descripcion = N'Imagen referencial de baño' WHERE Url = N'/assets/habitaciones/simple-bano.jpg';
UPDATE dbo.HabitacionFotos SET Url = N'/assets/habitaciones/referenciales/doble.png', Descripcion = N'Imagen referencial de habitación' WHERE Url = N'/assets/habitaciones/doble.jpg';
UPDATE dbo.HabitacionFotos SET Url = N'/assets/habitaciones/referenciales/bano.png', Descripcion = N'Imagen referencial de baño' WHERE Url = N'/assets/habitaciones/doble-bano.jpg';
UPDATE dbo.HabitacionFotos SET Url = N'/assets/habitaciones/referenciales/suite-ejecutiva.png', Descripcion = N'Imagen referencial de habitación' WHERE Url = N'/assets/habitaciones/suite-ejecutiva.jpg';
UPDATE dbo.HabitacionFotos SET Url = N'/assets/habitaciones/referenciales/bano.png', Descripcion = N'Imagen referencial de baño' WHERE Url = N'/assets/habitaciones/suite-ejecutiva-bano.jpg';
UPDATE dbo.HabitacionFotos SET Url = N'/assets/habitaciones/referenciales/suite-presidencial.png', Descripcion = N'Imagen referencial de habitación' WHERE Url = N'/assets/habitaciones/suite-presidencial.jpg';
UPDATE dbo.HabitacionFotos SET Url = N'/assets/habitaciones/referenciales/bano.png', Descripcion = N'Imagen referencial de baño' WHERE Url = N'/assets/habitaciones/suite-presidencial-bano.jpg';
UPDATE dbo.HabitacionFotos SET Url = N'/assets/habitaciones/referenciales/familiar.png', Descripcion = N'Imagen referencial de habitación' WHERE Url = N'/assets/habitaciones/familiar.jpg';
UPDATE dbo.HabitacionFotos SET Url = N'/assets/habitaciones/referenciales/bano.png', Descripcion = N'Imagen referencial de baño' WHERE Url = N'/assets/habitaciones/familiar-bano.jpg';
COMMIT TRANSACTION;
