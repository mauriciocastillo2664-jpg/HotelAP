param([switch]$Validar)
$ErrorActionPreference = 'Stop'
$raiz = $PSScriptRoot
$salida = Join-Path $raiz 'Hotel.Mobil\android\build\revision-reservas'
$api = 'D:\Publicados\Hotel.Api'
$marca = Get-Date -Format 'yyyyMMdd-HHmmss-fff'
$respaldo = Join-Path $salida "respaldo-$marca"
$offline = Join-Path $api 'app_offline.htm'
$archivos = @{}
$copiados = @()
$pausado = $false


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
        if ($nombre -in @("web.config","configuracion-api.json")) { continue }
        if ($nombre -eq 'index.html') {
            $archivos[$ruta] = $f.FullName
        } elseif (Test-Path -LiteralPath $ruta) {
            if ((Get-FileHash -LiteralPath $ruta).Hash -ne (Get-FileHash -LiteralPath $f.FullName).Hash) {
                throw "Cambio no previsto en $ruta. Se conserva la version instalada."
            }
        } elseif ($nombre -match '^(chunk|main|polyfills|styles)-[A-Za-z0-9_-]+\.(js|css)$') {
            if (!$Validar) { Copiar-VerificadoHotel $f.FullName $ruta }
        } else {
            throw "Falta un recurso de $sitio en IIS: $nombre"
        }
    }
}
foreach ($ruta in $archivos.Keys) {
    if (!(Test-Path -LiteralPath $archivos[$ruta])) { throw "Falta el archivo compilado de $ruta" }
    if ($Validar) { continue }
    $copia = Join-Path $respaldo ($ruta.Substring(3).Replace('\','_'))
    Copiar-VerificadoHotel $ruta $copia
}
if ($Validar) { Write-Host 'Paquete validado'; return }
Write-Host "Respaldo de aplicaciones: $respaldo"
try {
    [IO.File]::WriteAllText($offline, 'Actualizando Hotel Palmera Dorada')
    $pausado = $true
    Start-Sleep -Seconds 4
    foreach ($ruta in $archivos.Keys) {
        $copiados += $ruta
        Copiar-VerificadoHotel $archivos[$ruta] $ruta
    }
} catch {
    foreach ($ruta in $copiados) {
        $copia = Join-Path $respaldo ($ruta.Substring(3).Replace('\','_'))
        Copiar-VerificadoHotel $copia $ruta
    }
    throw
} finally {
    if ($pausado) { Remove-Item -LiteralPath $offline }
}
Write-Host 'Archivos de IIS actualizados y verificados'
