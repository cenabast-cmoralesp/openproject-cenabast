# ==============================================================================
# CENABAST - Reinicio Limpio Automatico e Inicio con Doble Clic (Sin Consola Manual)
# Limpia contenedores/volumenes previos trabados y levanta una instalacion limpia.
# ==============================================================================
$ErrorActionPreference = "Continue"
$ProjectRoot = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Set-Location $ProjectRoot

Write-Host "======================================================================" -ForegroundColor Cyan
Write-Host "  CENABAST - Limpiando intento anterior y preparando instalacion limpia" -ForegroundColor Cyan
Write-Host "======================================================================" -ForegroundColor Cyan

if (Get-Command docker -ErrorAction SilentlyContinue) {
    $ids = & docker ps -aq --filter "name=openproject" 2>$null
    if ($ids) { & docker rm -f $ids *> $null }
    & docker volume rm cenabast_op_pgdata cenabast_op_assets *> $null
} elseif (Get-Command wsl -ErrorAction SilentlyContinue) {
    & wsl --exec sh -c 'ids=$(docker ps -aq --filter name=openproject); [ -n "$ids" ] && docker rm -f $ids >/dev/null 2>&1; docker volume rm cenabast_op_pgdata cenabast_op_assets >/dev/null 2>&1; exit 0'
}

$OldEnv = Join-Path $ProjectRoot ".env"
if (Test-Path $OldEnv) {
    Remove-Item $OldEnv -Force -ErrorAction SilentlyContinue
}

Write-Host "[OK] Limpieza completada. Iniciando plataforma automaticamente..." -ForegroundColor Green
$ErrorActionPreference = "Stop"
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $ProjectRoot "iniciar_plataforma.ps1") -AbrirNavegador
