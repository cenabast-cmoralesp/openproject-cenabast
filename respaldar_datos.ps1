# ==============================================================================
# CENABAST - Respaldo en Caliente de Base de Datos PostgreSQL (pg_dump)
# Genera un volcado SQL consistente con marca de tiempo en backups/
# ==============================================================================
$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $ProjectRoot

$BackupDir = Join-Path $ProjectRoot "backups"
if (-not (Test-Path $BackupDir)) {
    New-Item -ItemType Directory -Path $BackupDir | Out-Null
}

$Timestamp = Get-Date -Format "yyyyMMdd_HHmmss"
$DumpFile = Join-Path $BackupDir "cenabast_openproject_db_$Timestamp.sql"

Write-Host "[CENABAST] Generando respaldo logico PostgreSQL en: $DumpFile ..." -ForegroundColor Yellow

if (Get-Command docker -ErrorAction SilentlyContinue) {
    & docker compose exec -T db pg_dump -U postgres -d openproject --clean --if-exists --no-owner | Out-File -FilePath $DumpFile -Encoding utf8
} elseif (Get-Command wsl -ErrorAction SilentlyContinue) {
    & wsl --cd $ProjectRoot --exec docker compose exec -T db pg_dump -U postgres -d openproject --clean --if-exists --no-owner | Out-File -FilePath $DumpFile -Encoding utf8
} else {
    throw "No se detecto Docker en Windows ni en WSL2."
}

if (-not (Test-Path $DumpFile) -or ((Get-Item $DumpFile).Length -lt 1024)) {
    throw "El archivo de respaldo generado esta vacio o incompleto."
}

$SizeKB = [math]::Round((Get-Item $DumpFile).Length / 1KB, 2)
Write-Host "[OK] Respaldo completado exitosamente ($SizeKB KB): $DumpFile" -ForegroundColor Green
