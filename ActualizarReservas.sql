USE [HotelBD];
SET NOCOUNT ON;
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
SET XACT_ABORT ON;
IF @@TRANCOUNT <> 0 OR (@@OPTIONS & 2) <> 0
    THROW 51000, 'Abra una consulta nueva sin transacciones implícitas.', 1;
IF DB_NAME() <> 'HotelBD' OR OBJECT_ID('dbo.sp_CrearReservacion','P') IS NULL
    OR OBJECT_ID('dbo.sp_ModificarReservacion','P') IS NULL
    OR COL_LENGTH('dbo.Reservaciones','TodoIncluido') IS NULL
    OR (SELECT compatibility_level FROM sys.databases WHERE database_id=DB_ID()) < 130
    THROW 51001, 'La base no tiene la versión requerida.', 1;

DECLARE @ruta nvarchar(4000) = CONVERT(nvarchar(3600), SERVERPROPERTY('InstanceDefaultBackupPath'));
IF NULLIF(@ruta,N'') IS NULL THROW 51002, 'No se encontró la carpeta de respaldo.', 1;
SET @ruta = @ruta + CASE WHEN RIGHT(@ruta,1)=N'\' THEN N'' ELSE N'\' END
    + N'HotelBD_Reservas_' + CONVERT(nvarchar(36),NEWID()) + N'.bak';
BEGIN TRY
    BACKUP DATABASE [HotelBD] TO DISK = @ruta WITH COPY_ONLY, CHECKSUM;
    RESTORE VERIFYONLY FROM DISK = @ruta WITH CHECKSUM;
    PRINT N'Respaldo verificado en ' + @ruta;
    BEGIN TRANSACTION;
    EXEC sys.sp_executesql N'ALTER PROCEDURE dbo.sp_CrearReservacion
    @ClienteId INT,
    @HabitacionId INT,
    @Inicio DATE,
    @Fin DATE,
    @Adultos INT,
    @Ninos INT = 0,
    @CodigoDescuento NVARCHAR(20) = NULL,       -- código promocional opcional
    @Observaciones NVARCHAR(300) = NULL,
    @UsuarioId INT = NULL,
    @TodoIncluido BIT = 0,
    @TarifaAdultoEsperada DECIMAL(10,2) = NULL,
    @TarifaNinoEsperada DECIMAL(10,2) = NULL,
    @Adicionales NVARCHAR(MAX) = NULL,
    @TotalEsperado DECIMAL(19,2) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    -- validaciones
    IF @Inicio >= @Fin
        THROW 50001, ''La fecha de entrada debe ser menor que la de salida.'', 1;
    IF @Inicio < CAST(GETDATE() AS DATE)
        THROW 50001, ''No se puede reservar en fechas pasadas.'', 1;
    IF DATEDIFF(DAY, @Inicio, @Fin) > CAST(dbo.fn_Parametro(''MaxNochesPorReserva'') AS INT)
        THROW 50001, ''La reservación supera el máximo de noches permitido.'', 1;
    IF NOT EXISTS (SELECT 1 FROM Clientes c INNER JOIN EstadosUsuario e ON e.Id = c.EstadoUsuarioId
                   WHERE c.Id = @ClienteId AND e.PermiteAcceso = 1)
        THROW 50001, ''El cliente no existe o no está activo.'', 1;

    DECLARE @Cuartos TABLE (Id INT PRIMARY KEY, Costo DECIMAL(19,2));
    INSERT @Cuartos (Id) VALUES (@HabitacionId);
    IF @Adicionales IS NOT NULL
    BEGIN
        IF ISJSON(@Adicionales) <> 1
            THROW 50001, ''La lista de habitaciones no es válida.'', 1;
        INSERT @Cuartos (Id) SELECT CONVERT(INT, [value]) FROM OPENJSON(@Adicionales);
    END;

    -- el código promocional tiene prioridad sobre el descuento fijo del cliente
    DECLARE @DescuentoId INT;
    IF @CodigoDescuento IS NOT NULL
    BEGIN
        SET @DescuentoId = dbo.fn_DescuentoValido(@CodigoDescuento, ''Hospedaje'');
        IF @DescuentoId IS NULL
            THROW 50001, ''El código de descuento no existe, está vencido o no aplica a hospedaje.'', 1;
    END
    ELSE
        SELECT @DescuentoId = DescuentoId FROM Clientes WHERE Id = @ClienteId;

    BEGIN TRANSACTION;
    BEGIN TRY
        DECLARE @Cantidad INT = (SELECT COUNT(*) FROM @Cuartos);
        IF @Cantidad = 0 OR @Adultos < @Cantidad OR @Ninos < 0
            THROW 50001, ''Se necesita al menos un adulto por habitación.'', 1;
        IF @Adultos % @Cantidad <> 0 OR @Ninos % @Cantidad <> 0
            THROW 50001, ''Distribuya los adultos y niños por igual entre las habitaciones.'', 1;

        DECLARE @PorCuarto INT = (@Adultos + @Ninos) / @Cantidad;
        DECLARE @Bloqueo INT;
        SELECT @Bloqueo = h.Id
        FROM dbo.Habitaciones h WITH (UPDLOCK, HOLDLOCK)
        JOIN @Cuartos c ON c.Id = h.Id
        ORDER BY h.Id;

        IF EXISTS (
            SELECT 1 FROM @Cuartos c
            WHERE dbo.fn_HabitacionDisponible(c.Id, @Inicio, @Fin, NULL) = 0
        )
            THROW 50002, ''Una habitación no está disponible en esas fechas.'', 1;

        UPDATE c SET Costo = dbo.fn_CostoHospedaje(t.Id, @Inicio, @Fin, @PorCuarto)
        FROM @Cuartos c
        JOIN dbo.Habitaciones h ON h.Id = c.Id
        JOIN dbo.TiposHabitacion t WITH (HOLDLOCK) ON t.Id = h.TipoHabitacionId
        WHERE h.Activo = 1 AND t.Activo = 1 AND t.CapacidadAdultos >= @Adultos / @Cantidad
            AND t.CapacidadAdultos + t.CapacidadNinos >= @PorCuarto;
        IF EXISTS (SELECT 1 FROM @Cuartos WHERE Costo IS NULL)
            THROW 50001, ''Revise la capacidad y el estado de cada habitación.'', 1;

        DECLARE @TarifaAdulto DECIMAL(10,2) = 0, @TarifaNino DECIMAL(10,2) = 0;
        DECLARE @CostoTI DECIMAL(19,2) = 0;
        IF @TodoIncluido = 1
        BEGIN
            SELECT @TarifaAdulto = TRY_CONVERT(DECIMAL(10,2), Valor)
            FROM dbo.Parametros WITH (HOLDLOCK) WHERE Clave = N''TodoIncluidoAdultoPorNoche'';
            SELECT @TarifaNino = TRY_CONVERT(DECIMAL(10,2), Valor)
            FROM dbo.Parametros WITH (HOLDLOCK) WHERE Clave = N''TodoIncluidoNinoPorNoche'';
            IF @TarifaAdulto IS NULL OR @TarifaNino IS NULL OR @TarifaAdulto <= 0 OR @TarifaNino <= 0
                THROW 50001, ''El plan todo incluido no tiene tarifas válidas.'', 1;
            IF @TarifaAdultoEsperada IS NULL OR @TarifaNinoEsperada IS NULL
                OR @TarifaAdultoEsperada <> @TarifaAdulto OR @TarifaNinoEsperada <> @TarifaNino
                THROW 50006, ''Las tarifas del plan cambiaron. Actualice los precios antes de reservar.'', 1;
            SET @CostoTI = DATEDIFF(DAY, @Inicio, @Fin) * (@Adultos * @TarifaAdulto + @Ninos * @TarifaNino);
        END;
        DECLARE @Subtotal DECIMAL(19,2) = (SELECT SUM(Costo) FROM @Cuartos) + @CostoTI;
        DECLARE @Descuento DECIMAL(19,2) = dbo.fn_MontoDescuento(@DescuentoId, @Subtotal - @CostoTI, ''Hospedaje'');
        DECLARE @Impuestos DECIMAL(19,2) = ROUND((@Subtotal - @Descuento) * CAST(dbo.fn_Parametro(''IVA'') AS DECIMAL(10,2)) / 100, 2);
        DECLARE @Total DECIMAL(19,2) = @Subtotal - @Descuento + @Impuestos;
        IF @TotalEsperado IS NOT NULL AND @Total <> @TotalEsperado
            THROW 50006, ''El precio cambió. Actualice la cotización.'', 1;
        IF @Total > 99999999.99
            THROW 50001, ''El importe de la reserva supera el máximo permitido.'', 1;
        DECLARE @Anticipo DECIMAL(19,2) = ROUND(@Total * CAST(dbo.fn_Parametro(''PorcentajeAnticipo'') AS DECIMAL(10,2)) / 100, 2);

        -- código único: HOT-AAAA-MM-00001
        DECLARE @Codigo NVARCHAR(25) = dbo.fn_Parametro(''PrefijoReservacion'') + ''-'' + FORMAT(GETDATE(), ''yyyy-MM'') + ''-''
                                     + RIGHT(''00000'' + CAST(NEXT VALUE FOR SeqReservacion AS VARCHAR), 5);
        DECLARE @Id INT;

        INSERT INTO Reservaciones (Codigo, ClienteId, FechaInicio, FechaFin, CantidadAdultos, CantidadNinos, EstadoReservacionId,
                                   DescuentoId, Subtotal, Descuento, Impuestos, Total, AnticipoRequerido, Observaciones, UsuarioCreacionId, TodoIncluido, TarifaTodoIncluidoAdulto, TarifaTodoIncluidoNino, MontoTodoIncluido)
        VALUES (@Codigo, @ClienteId, @Inicio, @Fin, @Adultos, @Ninos, 1,   -- 1 = PendientePago
                CASE WHEN @Descuento > 0 THEN @DescuentoId END, @Subtotal, @Descuento, @Impuestos, @Total, @Anticipo, @Observaciones, @UsuarioId, @TodoIncluido, @TarifaAdulto, @TarifaNino, @CostoTI);
        SET @Id = SCOPE_IDENTITY();

        INSERT INTO ReservacionHabitaciones (ReservacionId, HabitacionId, FechaInicio, FechaFin, Subtotal)
        SELECT @Id, Id, @Inicio, @Fin, Costo FROM @Cuartos ORDER BY CASE WHEN Id = @HabitacionId THEN 0 ELSE 1 END, Id;

        -- el titular queda como primer huésped
        INSERT INTO HuespedesReservacion (ReservacionId, NombreCompleto, TipoIdentificacionId, NumeroIdentificacion, EsTitular)
        SELECT @Id, Nombres + '' '' + Apellidos, TipoIdentificacionId, NumeroIdentificacion, 1 FROM Clientes WHERE Id = @ClienteId;

        -- se abre la cuenta de la reservación, todavía sin abonos
        INSERT INTO Pagos (ClienteId, ReservacionId, MontoTotal) VALUES (@ClienteId, @Id, @Total);

        INSERT INTO HistorialReservacion (ReservacionId, EstadoAnteriorId, EstadoNuevoId, UsuarioId, Motivo)
        VALUES (@Id, NULL, 1, @UsuarioId, ''Reservación creada'');

        INSERT INTO Auditoria (UsuarioId, Accion, Entidad, EntidadId, Datos)
        VALUES (@UsuarioId, ''CrearReservacion'', ''Reservacion'', @Id, @Codigo);

        COMMIT;
        SELECT @Id AS ReservacionId, @Codigo AS Codigo, @Total AS Total, @Anticipo AS AnticipoRequerido;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK;
        THROW;
    END CATCH
END';

    EXEC sys.sp_executesql N'ALTER PROCEDURE dbo.sp_ModificarReservacion
    @ReservacionId INT,
    @Inicio DATE,
    @Fin DATE,
    @Adultos INT,
    @Ninos INT = 0,
    @UsuarioId INT = NULL,
    @ClienteId INT = NULL                        -- si lo pide un huésped: solo su propia reserva
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @Estado INT, @Dueno INT, @DescuentoId INT;
    SELECT @Estado = EstadoReservacionId, @Dueno = ClienteId, @DescuentoId = DescuentoId
    FROM Reservaciones WHERE Id = @ReservacionId;

    IF @Estado IS NULL
        THROW 50004, ''La reservación no existe.'', 1;
    IF @ClienteId IS NOT NULL AND @ClienteId <> @Dueno
        THROW 50001, ''No puede modificar reservaciones de otro cliente.'', 1;
    IF @Estado NOT IN (1, 2)
        THROW 50001, ''Solo se pueden modificar reservaciones pendientes o confirmadas.'', 1;
    IF @Inicio >= @Fin
        THROW 50001, ''La fecha de entrada debe ser menor que la de salida.'', 1;
    IF @Inicio < CAST(GETDATE() AS DATE)
        THROW 50001, ''No se puede reservar en fechas pasadas.'', 1;
    IF DATEDIFF(DAY, @Inicio, @Fin) > CAST(dbo.fn_Parametro(''MaxNochesPorReserva'') AS INT)
        THROW 50001, ''La reservación supera el máximo de noches permitido.'', 1;

    DECLARE @Cuartos TABLE (Id INT PRIMARY KEY, Costo DECIMAL(19,2));
    INSERT @Cuartos (Id)
    SELECT HabitacionId FROM dbo.ReservacionHabitaciones WHERE ReservacionId = @ReservacionId;

    -- conserva el descuento que ya tenía; si no tenía, usa el del cliente
    IF @DescuentoId IS NULL
        SELECT @DescuentoId = DescuentoId FROM Clientes WHERE Id = @Dueno;

    BEGIN TRANSACTION;
    BEGIN TRY
        IF NOT EXISTS (
            SELECT 1 FROM dbo.Reservaciones WITH (UPDLOCK, HOLDLOCK)
            WHERE Id = @ReservacionId AND EstadoReservacionId IN (1, 2)
                AND EstadoReservacionId = @Estado AND ClienteId = @Dueno
        )
            THROW 50002, ''El estado de la reserva cambió. Actualice antes de modificar.'', 1;

        DECLARE @Cantidad INT = (SELECT COUNT(*) FROM @Cuartos);
        IF @Cantidad = 0 OR @Adultos < @Cantidad OR @Ninos < 0
            THROW 50001, ''Se necesita al menos un adulto por habitación.'', 1;
        IF @Adultos % @Cantidad <> 0 OR @Ninos % @Cantidad <> 0
            THROW 50001, ''Distribuya los adultos y niños por igual entre las habitaciones.'', 1;

        DECLARE @PorCuarto INT = (@Adultos + @Ninos) / @Cantidad;
        DECLARE @Bloqueo INT;
        SELECT @Bloqueo = h.Id
        FROM dbo.Habitaciones h WITH (UPDLOCK, HOLDLOCK)
        JOIN @Cuartos c ON c.Id = h.Id
        ORDER BY h.Id;

        IF EXISTS (
            SELECT 1 FROM @Cuartos c
            WHERE dbo.fn_HabitacionDisponible(c.Id, @Inicio, @Fin, @ReservacionId) = 0
        )
            THROW 50002, ''Una habitación no está disponible en esas fechas.'', 1;

        UPDATE c SET Costo = dbo.fn_CostoHospedaje(t.Id, @Inicio, @Fin, @PorCuarto)
        FROM @Cuartos c
        JOIN dbo.Habitaciones h ON h.Id = c.Id
        JOIN dbo.TiposHabitacion t WITH (HOLDLOCK) ON t.Id = h.TipoHabitacionId
        WHERE h.Activo = 1 AND t.Activo = 1 AND t.CapacidadAdultos >= @Adultos / @Cantidad
            AND t.CapacidadAdultos + t.CapacidadNinos >= @PorCuarto;
        IF EXISTS (SELECT 1 FROM @Cuartos WHERE Costo IS NULL)
            THROW 50001, ''Revise la capacidad y el estado de cada habitación.'', 1;

        DECLARE @CostoTI DECIMAL(19,2) = 0;
        SELECT @CostoTI = CASE WHEN TodoIncluido = 1 THEN DATEDIFF(DAY, @Inicio, @Fin)
            * (@Adultos * TarifaTodoIncluidoAdulto + @Ninos * TarifaTodoIncluidoNino) ELSE 0 END
        FROM dbo.Reservaciones WHERE Id = @ReservacionId;
        DECLARE @Subtotal DECIMAL(19,2) = (SELECT SUM(Costo) FROM @Cuartos) + @CostoTI;
        DECLARE @Descuento DECIMAL(19,2) = dbo.fn_MontoDescuento(@DescuentoId, @Subtotal - @CostoTI, ''Hospedaje'');
        DECLARE @Impuestos DECIMAL(19,2) = ROUND((@Subtotal - @Descuento) * CAST(dbo.fn_Parametro(''IVA'') AS DECIMAL(10,2)) / 100, 2);
        DECLARE @Total DECIMAL(19,2) = @Subtotal - @Descuento + @Impuestos;
        IF @Total > 99999999.99
            THROW 50001, ''El importe de la reserva supera el máximo permitido.'', 1;
        DECLARE @Anticipo DECIMAL(19,2) = ROUND(@Total * CAST(dbo.fn_Parametro(''PorcentajeAnticipo'') AS DECIMAL(10,2)) / 100, 2);
        DECLARE @Abonado DECIMAL(10,2) = (SELECT TotalAbonado FROM Pagos WHERE ReservacionId = @ReservacionId);

        IF @Abonado > @Total
            THROW 50001, ''Lo abonado supera el nuevo total. Reverse un abono antes de modificar.'', 1;

        -- el estado depende de si lo abonado cubre el NUEVO anticipo
        DECLARE @NuevoEstado INT = CASE WHEN @Abonado >= @Anticipo THEN 2 ELSE 1 END;

        UPDATE Reservaciones
        SET FechaInicio = @Inicio, FechaFin = @Fin, CantidadAdultos = @Adultos, CantidadNinos = @Ninos,
            DescuentoId = CASE WHEN @Descuento > 0 THEN @DescuentoId END,
            Subtotal = @Subtotal, MontoTodoIncluido = @CostoTI, Descuento = @Descuento, Impuestos = @Impuestos, Total = @Total,
            AnticipoRequerido = @Anticipo, EstadoReservacionId = @NuevoEstado
        WHERE Id = @ReservacionId;

        UPDATE rh SET FechaInicio = @Inicio, FechaFin = @Fin, Subtotal = c.Costo
        FROM dbo.ReservacionHabitaciones rh
        JOIN @Cuartos c ON c.Id = rh.HabitacionId
        WHERE rh.ReservacionId = @ReservacionId;

        EXEC sp_ActualizarPago @ReservacionId = @ReservacionId;

        INSERT INTO HistorialReservacion (ReservacionId, EstadoAnteriorId, EstadoNuevoId, UsuarioId, Motivo)
        VALUES (@ReservacionId, @Estado, @NuevoEstado, @UsuarioId,
                ''Modificada: '' + CONVERT(VARCHAR(10), @Inicio, 23) + '' a '' + CONVERT(VARCHAR(10), @Fin, 23)
                + '', '' + CAST(@Adultos AS VARCHAR) + '' adultos y '' + CAST(@Ninos AS VARCHAR) + '' niños'');

        INSERT INTO Auditoria (UsuarioId, Accion, Entidad, EntidadId, Datos)
        VALUES (@UsuarioId, ''ModificarReservacion'', ''Reservacion'', @ReservacionId, CAST(@Total AS VARCHAR(20)));
        COMMIT;

        SELECT r.Id AS ReservacionId, er.Nombre AS Estado, r.Total, r.AnticipoRequerido, p.TotalAbonado, p.Saldo
        FROM Reservaciones r
        INNER JOIN EstadosReservacion er ON er.Id = r.EstadoReservacionId
        INNER JOIN Pagos p ON p.ReservacionId = r.Id
        WHERE r.Id = @ReservacionId;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK;
        THROW;
    END CATCH
END';
    IF (SELECT COUNT(*) FROM sys.parameters WHERE object_id=OBJECT_ID('dbo.sp_CrearReservacion')
        AND name IN ('@Adicionales','@TotalEsperado')) <> 2
        OR (SELECT COUNT(*) FROM sys.sql_modules WHERE object_id IN
            (OBJECT_ID('dbo.sp_CrearReservacion'), OBJECT_ID('dbo.sp_ModificarReservacion'))
            AND uses_quoted_identifier=1 AND uses_ansi_nulls=1 AND definition LIKE '%@Cuartos%') <> 2
        THROW 51003, 'Falló la comprobación de los procedimientos.', 1;
    COMMIT;
    SELECT N'Procedimientos actualizados' AS Resultado, @ruta AS Respaldo;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK;
    THROW;
END CATCH;