$ErrorActionPreference = 'Stop'
$raiz = $PSScriptRoot
$salida = Join-Path $raiz 'Hotel.Mobil\android\build\revision-precios'
$api = 'D:\Publicados\Hotel.Api'
$marca = Get-Date -Format 'yyyyMMdd-HHmmss-fff'
$respaldo = Join-Path $salida "respaldo-$marca"
$offline = Join-Path $api 'app_offline.htm'
$archivos = @{}
$copiados = @()
$pausado = $false
$transaccion = $null

function Copiar-VerificadoHotel([string]$origen, [string]$destino) {
    Copy-Item -LiteralPath $origen -Destination $destino -Force
    if ((Get-FileHash -LiteralPath $origen).Hash -ne (Get-FileHash -LiteralPath $destino).Hash) {
        throw "Error al verificar $destino"
    }
}

if (Test-Path -LiteralPath $offline) { throw 'La API ya esta detenida por otra publicacion.' }
New-Item -ItemType Directory -Path $respaldo | Out-Null
foreach ($dll in 'Hotel.Dominio.dll','Hotal.AccesoDatos.dll','Hotel.LogicaNegocio.dll','Hotel.API.dll') {
    $archivos["$api\$dll"] = "$salida\api\$dll"
}
foreach ($sitio in 'Web','Mobil') {
    $origen = "$salida\$sitio\browser"
    $destino = "D:\Publicados\Hotel.$sitio"
    if (!(Test-Path "$origen\index.html")) { throw "Falta compilar $sitio" }
    foreach ($f in Get-ChildItem $origen -Recurse -File) {
        $nombre = $f.FullName.Substring($origen.Length + 1)
        $ruta = Join-Path $destino $nombre
        if ($nombre -eq 'index.html') {
            $archivos[$ruta] = $f.FullName
        } elseif (Test-Path -LiteralPath $ruta) {
            if ((Get-FileHash -LiteralPath $ruta).Hash -ne (Get-FileHash -LiteralPath $f.FullName).Hash) {
                throw "Cambio no previsto en $ruta. Se conserva la version instalada."
            }
        } elseif ($nombre -match '^(chunk|main|polyfills|styles)-[A-Za-z0-9_-]+\.(js|css)$') {
            Copiar-VerificadoHotel $f.FullName $ruta
        } else {
            throw "Falta un recurso de $sitio en IIS: $nombre"
        }
    }
}
foreach ($ruta in $archivos.Keys) {
    if (!(Test-Path -LiteralPath $archivos[$ruta])) { throw "Falta el archivo compilado de $ruta" }
    $copia = Join-Path $respaldo ($ruta.Substring(3).Replace('\','_'))
    Copiar-VerificadoHotel $ruta $copia
}
Write-Host "Respaldo de aplicaciones: $respaldo"

$conexion = New-Object System.Data.SqlClient.SqlConnection 'Server=.\SQLEXPRESS;Database=HotelBD;Integrated Security=True;Application Name=HotelAP-Precios'
try {
    $conexion.Open()
    $cmd = $conexion.CreateCommand()
    $cmd.CommandTimeout = 180
    $cmd.CommandText = @"
DECLARE @archivo nvarchar(4000) = CAST(SERVERPROPERTY('InstanceDefaultBackupPath') AS nvarchar(3500))
    + N'\HotelBD-Precios-$marca.bak';
IF @archivo IS NULL THROW 50001, 'Falta la ruta de respaldos SQL', 1;
BACKUP DATABASE HotelBD TO DISK = @archivo WITH COPY_ONLY, CHECKSUM;
RESTORE VERIFYONLY FROM DISK = @archivo WITH CHECKSUM;
SELECT @archivo;
"@
    $bak = $cmd.ExecuteScalar()
    Write-Host "Respaldo SQL verificado: $bak"
    $sql = Get-Content -LiteralPath "$raiz\Base de datos\Precios en colones.sql" -Raw -Encoding UTF8
    # Incluir la conversion del descuento de prueba sin tocar los documentos emitidos.
    $inicio = $sql.IndexOf('UPDATE pl SET Precio')
    $fin = $sql.IndexOf('COMMIT TRANSACTION;')
    if ($inicio -lt 0 -or $fin -le $inicio) { throw 'Revise el script de precios.' }
    $precios = $sql.Substring($inicio, $fin - $inicio)
    [IO.File]::WriteAllText($offline, 'Actualizando Hotel Palmera Dorada')
    $pausado = $true
    Start-Sleep -Seconds 3
    $transaccion = $conexion.BeginTransaction()
    $cmd.Transaction = $transaccion
    $cmd.CommandText = "SET XACT_ABORT ON; SET QUOTED_IDENTIFIER ON; SET ANSI_NULLS ON; SET ARITHABORT ON; SET ANSI_WARNINGS ON; $precios"
    $filas = $cmd.ExecuteNonQuery()
    $cmd.CommandText = @"
IF NOT EXISTS (SELECT 1 FROM dbo.TiposHabitacion WHERE Nombre=N'Doble Estándar' AND PrecioBasePorNoche >= 1000)
    THROW 50001, 'Revise la tarifa de habitacion doble', 1;
IF NOT EXISTS (SELECT 1 FROM dbo.Platillos WHERE Nombre=N'Café Americano' AND Precio >= 100)
    THROW 50001, 'Revise el precio del cafe', 1;
IF EXISTS (SELECT 1 FROM dbo.Descuentos WHERE Codigo = 'BIENVENIDA' AND Tipo = 'MontoFijo' AND Valor = 20)
    THROW 50001, 'No se actualizo BIENVENIDA. Revise el tipo y el area del descuento.', 1;
SELECT Codigo AS Nombre, Valor AS Precio FROM dbo.Descuentos WHERE Codigo = 'BIENVENIDA'
UNION ALL SELECT Nombre, PrecioBasePorNoche FROM dbo.TiposHabitacion
UNION ALL SELECT Nombre, Precio FROM dbo.Platillos;
"@
    $tabla = New-Object System.Data.DataTable
    $tabla.Load($cmd.ExecuteReader())
    $tabla | Format-Table -AutoSize | Out-Host
    foreach ($ruta in $archivos.Keys) {
        $copiados += $ruta
        Copiar-VerificadoHotel $archivos[$ruta] $ruta
    }
    $transaccion.Commit()
    $transaccion = $null
    Write-Host "Actualizacion completada. Filas de precios modificadas: $filas"
} catch {
    if ($transaccion -and $transaccion.Connection) { $transaccion.Rollback() }
    foreach ($ruta in $copiados) {
        $copia = Join-Path $respaldo ($ruta.Substring(3).Replace('\','_'))
        Copiar-VerificadoHotel $copia $ruta
    }
    throw
} finally {
    $conexion.Dispose()
    if ($pausado) { Remove-Item -LiteralPath $offline }
}

