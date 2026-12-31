#Requires -Version 5.1
<#
.SYNOPSIS
  Instalador y actualizador verificado (SHA-256 + manifest.key) de la extensión Eloísa HHR para Windows.
  Sin dependencias externas (no requiere Node.js, Git ni gh CLI).

.EXAMPLE
  # Actualizar o instalar ahora en Documentos\Extensión HHR Hospitalizados:
  powershell -NoProfile -ExecutionPolicy Bypass -File .\actualizar-eloisa-hhr.ps1

.EXAMPLE
  # Configurar actualización automática silenciosa en cada inicio de sesión de Windows (sin permisos de administrador):
  powershell -NoProfile -ExecutionPolicy Bypass -File .\actualizar-eloisa-hhr.ps1 -InstallAutoUpdate
#>
[CmdletBinding()]
param(
  [string]$TargetDir = '',
  [string]$BaseUrl = 'https://github.com/DanielOpazoD/extensioneloisahhr/releases/latest/download',
  [switch]$InstallAutoUpdate,
  [switch]$UninstallAutoUpdate,
  [switch]$Silent,
  [switch]$AllowInsecureBaseUrl
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$ExpectedRepo = 'DanielOpazoD/extensioneloisahhr'
$TaskName = 'EloisaHHR-AutoUpdate'
$DefaultFolderName = 'Extensión HHR Hospitalizados'

function Write-Info([string]$Message) {
  if (-not $Silent) { Write-Host $Message }
}

function Assert-Condition([bool]$Ok, [string]$Message) {
  if (-not $Ok) { throw $Message }
}

function Parse-SemVer([string]$Text) {
  Assert-Condition ($Text -match '^\d+\.\d+\.\d+$') "Versión inválida: $Text"
  return [int[]]($Text.Split('.'))
}

function Compare-SemVer([int[]]$Left, [int[]]$Right) {
  for ($i = 0; $i -lt 3; $i++) {
    if ($Left[$i] -ne $Right[$i]) { return $Left[$i] - $Right[$i] }
  }
  return 0
}

function Resolve-TargetDirectory([string]$Requested) {
  if ($Requested) { return [System.IO.Path]::GetFullPath($Requested) }
  $docs = [Environment]::GetFolderPath('MyDocuments')
  if (-not $docs) { $docs = Join-Path $env:USERPROFILE 'Documents' }
  return Join-Path $docs $DefaultFolderName
}

function Prune-Backups([string]$ParentDir, [string]$KeepPath = '', [int]$MaxKeep = 2) {
  $keepFull = if ($KeepPath) { [System.IO.Path]::GetFullPath($KeepPath) } else { '' }
  $dirs = @(Get-ChildItem -LiteralPath $ParentDir -Directory -Force -ErrorAction SilentlyContinue |
    Where-Object {
      $_.Name.StartsWith('.hhr-sync-') -and
      -not ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) -and
      (Test-Path -LiteralPath (Join-Path $_.FullName 'anterior\manifest.json'))
    } | Sort-Object LastWriteTimeUtc -Descending)
  $ordered = @()
  if ($keepFull) { $ordered += @($dirs | Where-Object { $_.FullName -eq $keepFull }) }
  $ordered += @($dirs | Where-Object { $_.FullName -ne $keepFull })
  foreach ($old in ($ordered | Select-Object -Skip $MaxKeep)) {
    Remove-Item -LiteralPath $old.FullName -Recurse -Force -ErrorAction SilentlyContinue
  }
}

function Test-ZipEntriesSafe([string]$ZipPath) {
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $zip = [System.IO.Compression.ZipFile]::OpenRead($ZipPath)
  try {
    $seen = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)
    foreach ($entry in $zip.Entries) {
      $rel = $entry.FullName.Replace('\', '/')
      if ($rel.EndsWith('/')) { continue }
      Assert-Condition (-not $rel.StartsWith('/') -and -not $rel.StartsWith('_metadata/')) "Ruta no permitida en el ZIP: $rel"
      foreach ($part in $rel.Split('/')) {
        Assert-Condition ($part -match '^[\w-][\w.-]*$' -and $part -ne '.' -and $part -ne '..') "Segmento inseguro en el ZIP: $rel"
      }
      Assert-Condition ($seen.Add($rel)) "Entrada duplicada en el ZIP: $rel"
    }
    Assert-Condition ($seen.Contains('manifest.json')) 'El ZIP no contiene manifest.json.'
  } finally {
    $zip.Dispose()
  }
}

function Install-ScheduledUpdater([string]$ResolvedTarget) {
  $appDir = Join-Path $env:LOCALAPPDATA 'EloisaHHR'
  New-Item -ItemType Directory -Path $appDir -Force | Out-Null
  $installedScript = Join-Path $appDir 'actualizar-eloisa-hhr.ps1'
  if ($PSCommandPath -and (Test-Path -LiteralPath $PSCommandPath)) {
    $sourceFull = [System.IO.Path]::GetFullPath($PSCommandPath)
    if ($sourceFull -ne [System.IO.Path]::GetFullPath($installedScript)) {
      Copy-Item -LiteralPath $sourceFull -Destination $installedScript -Force
    }
  } else {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    Invoke-WebRequest -UseBasicParsing -Uri "$BaseUrl/actualizar-eloisa-hhr.ps1" -OutFile $installedScript -TimeoutSec 20
  }
  $args = "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$installedScript`" -TargetDir `"$ResolvedTarget`" -Silent"
  $action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $args
  $trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
  $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable
  Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -Description 'Actualiza la extensión Eloísa HHR al iniciar sesión.' -Force | Out-Null
  Write-Info "Auto-actualización activada ($TaskName) al iniciar sesión en Windows."
}

function Uninstall-ScheduledUpdater {
  Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
  Write-Info "Auto-actualización desactivada ($TaskName)."
}

if ($UninstallAutoUpdate) {
  Uninstall-ScheduledUpdater
  exit 0
}

Assert-Condition ($AllowInsecureBaseUrl -or $BaseUrl.StartsWith('https://')) 'BaseUrl debe usar HTTPS.'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$target = Resolve-TargetDirectory $TargetDir
if ($InstallAutoUpdate) {
  Install-ScheduledUpdater $target
}

$parentDir = Split-Path -Parent $target
if (-not (Test-Path -LiteralPath $parentDir)) {
  New-Item -ItemType Directory -Path $parentDir -Force | Out-Null
}

$releaseUrl = ($BaseUrl.TrimEnd('/')) + '/release.json'
$zipUrl = ($BaseUrl.TrimEnd('/')) + '/eloisa-hhr.zip'

Write-Info 'Consultando última publicación oficial de Eloísa HHR...'
$release = Invoke-RestMethod -Uri $releaseUrl -TimeoutSec 20
Assert-Condition ($release.sourceRepository -eq $ExpectedRepo) 'Repositorio de origen no coincide con el oficial.'
$nextVersion = [string]$release.version
$nextBuildId = ([string]$release.buildId).ToLowerInvariant()
$expectedSha = ([string]$release.sha256).ToLowerInvariant()
$expectedAsset = "eloisa-extension-$nextVersion-$($nextBuildId.Substring(0, 12)).zip"
$nextSemVer = Parse-SemVer $nextVersion
Assert-Condition ($nextBuildId -match '^[a-f0-9]{64}$') 'buildId inválido en release.json.'
Assert-Condition ($expectedSha -match '^[a-f0-9]{64}$') 'SHA-256 inválido en release.json.'
Assert-Condition ([string]$release.assetName -eq $expectedAsset) 'Nombre de paquete no verificado en release.json.'

$hasExisting = Test-Path -LiteralPath (Join-Path $target 'manifest.json')
$oldKey = ''
if ($hasExisting) {
  $oldManifest = Get-Content -LiteralPath (Join-Path $target 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
  $oldVersion = [string]$oldManifest.version
  $oldVersionName = [string]$oldManifest.version_name
  $oldKey = [string]$oldManifest.key
  $delta = Compare-SemVer $nextSemVer (Parse-SemVer $oldVersion)
  if ($delta -eq 0 -and $oldVersionName -eq "$nextVersion+hhr1.$nextBuildId") {
    Write-Info "Extensión Eloísa HHR ya está al día (v$nextVersion) en: $target"
    Prune-Backups -ParentDir $parentDir -MaxKeep 2
    exit 0
  }
  Assert-Condition ($delta -ge 0) "La versión instalada ($oldVersion) es posterior a la publicada ($nextVersion)."
}

$tmpRoot = Join-Path ([System.IO.Path]::GetTempPath()) ('hhr-dl-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
$workDir = Join-Path $parentDir ('.hhr-sync-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
$stageDir = Join-Path $workDir 'nueva'
$backupDir = Join-Path $workDir 'anterior'

New-Item -ItemType Directory -Path $tmpRoot -Force | Out-Null
New-Item -ItemType Directory -Path $stageDir -Force | Out-Null

try {
  $zipFile = Join-Path $tmpRoot 'eloisa-hhr.zip'
  Write-Info "Descargando v$nextVersion..."
  Invoke-WebRequest -UseBasicParsing -Uri $zipUrl -OutFile $zipFile -TimeoutSec 60

  $actualSha = (Get-FileHash -LiteralPath $zipFile -Algorithm SHA256).Hash.ToLowerInvariant()
  Assert-Condition ($actualSha -eq $expectedSha) 'La huella SHA-256 de la descarga no coincide con release.json.'

  Test-ZipEntriesSafe $zipFile
  Expand-Archive -LiteralPath $zipFile -DestinationPath $stageDir -Force

  $newManifestPath = Join-Path $stageDir 'manifest.json'
  Assert-Condition (Test-Path -LiteralPath $newManifestPath) 'Falta manifest.json tras extraer.'
  $newManifest = Get-Content -LiteralPath $newManifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
  Assert-Condition ([string]$newManifest.version -eq $nextVersion) 'Versión de manifest.json no coincide.'
  Assert-Condition ([string]$newManifest.version_name -eq "$nextVersion+hhr1.$nextBuildId") 'Huella version_name no coincide.'
  Assert-Condition (-not [string]::IsNullOrWhiteSpace([string]$newManifest.key)) 'El paquete no declara manifest.key.'
  if ($hasExisting -and $oldKey) {
    Assert-Condition ([string]$newManifest.key -eq $oldKey) 'La clave de identidad (manifest.key) cambió; actualización rechazada.'
  }

  $oldMeta = Join-Path $target '_metadata'
  if ($hasExisting -and (Test-Path -LiteralPath $oldMeta)) {
    Copy-Item -LiteralPath $oldMeta -Destination (Join-Path $stageDir '_metadata') -Recurse -Force
  }

  if ($hasExisting) {
    try {
      Move-Item -LiteralPath $target -Destination $backupDir
    } catch {
      throw 'No se pudo reemplazar la carpeta porque Chrome tiene archivos en uso. Cierra Chrome o reinicia sesión e intenta nuevamente.'
    }
    try {
      Move-Item -LiteralPath $stageDir -Destination $target
    } catch {
      if ((Test-Path -LiteralPath $target) -and -not (Test-Path -LiteralPath $stageDir)) {
        Move-Item -LiteralPath $target -Destination $stageDir -ErrorAction SilentlyContinue
      }
      if (Test-Path -LiteralPath $backupDir) {
        Move-Item -LiteralPath $backupDir -Destination $target -ErrorAction SilentlyContinue
      }
      throw
    }
    Prune-Backups -ParentDir $parentDir -KeepPath $workDir -MaxKeep 2
    Write-Info "Extensión Eloísa HHR v$nextVersion actualizada y verificada en: $target"
    Write-Info 'Si Chrome ya estaba abierto, pulsa Actualizar en chrome://extensions y recarga Eloísa.'
  } else {
    Move-Item -LiteralPath $stageDir -Destination $target
    Remove-Item -LiteralPath $workDir -Recurse -Force -ErrorAction SilentlyContinue
    Write-Info "Extensión Eloísa HHR v$nextVersion instalada y verificada en: $target"
    Write-Info 'Abre chrome://extensions -> Modo Desarrollador -> Cargar descomprimida y elige esa carpeta (solo una vez).'
  }
} finally {
  Remove-Item -LiteralPath $tmpRoot -Recurse -Force -ErrorAction SilentlyContinue
  if (Test-Path -LiteralPath $stageDir) {
    Remove-Item -LiteralPath $stageDir -Recurse -Force -ErrorAction SilentlyContinue
  }
  if ((Test-Path -LiteralPath $workDir) -and -not (Test-Path -LiteralPath $backupDir)) {
    Remove-Item -LiteralPath $workDir -Recurse -Force -ErrorAction SilentlyContinue
  }
}
