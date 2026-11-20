# ==============================================================================
# CENABAST - Detencion Ordenada de Plataforma OpenProject (Windows)
# Preserva intactos los volumenes persistentes cenabast_op_pgdata y cenabast_op_assets.
# ==============================================================================
$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $ProjectRoot

Write-Host "[CENABAST] Deteniendo servicios de OpenProject de forma segura (datos preservados)..." -ForegroundColor Yellow

if (Get-Command docker -ErrorAction SilentlyContinue) {
    & docker compose stop
} elseif (Get-Command wsl -ErrorAction SilentlyContinue) {
    & wsl --cd $ProjectRoot --exec docker compose stop
} else {
    throw "No se detecto Docker en Windows ni en WSL2."
}

if ($LASTEXITCODE -ne 0) {
    throw "Error al detener los contenedores (codigo $LASTEXITCODE)."
}

# Liberar proceso keep-alive de WSL2 si fue iniciado por iniciar_plataforma.ps1
$KeepAliveProcs = Get-CimInstance Win32_Process -Filter "Name = 'wsl.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -match "sleep infinity" }
foreach ($proc in $KeepAliveProcs) {
    Stop-Process -Id $proc.ProcessId -Force -ErrorAction SilentlyContinue
}

Write-Host "[OK] Servicios detenidos correctamente. Los volumenes de base de datos y adjuntos permanecen intactos." -ForegroundColor Green
