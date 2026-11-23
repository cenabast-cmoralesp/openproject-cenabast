# ==============================================================================
# CENABAST - Asistente para Habilitar Acceso Multi-Usuario en Red Local (LAN)
# Configura OPENPROJECT_HOST__NAME con la IP/Dominio del PC servidor y, si se
# ejecuta como Administrador en Windows, habilita Firewall y reenvio WSL2.
# ==============================================================================
param(
    [string]$HostRed = "",
    [int]$Puerto = 8080
)

$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Set-Location $ProjectRoot

if (-not $HostRed) {
    $IpDetectada = (Get-NetIPAddress -AddressFamily IPv4 |
        Where-Object { $_.IPAddress -notmatch "^(127\.|169\.254\.|172\.(1[6-9]|2[0-9]|3[0-1])\.)" -and $_.PrefixOrigin -ne "WellKnown" } |
        Select-Object -First 1 -ExpandProperty IPAddress)
    if (-not $IpDetectada) { $IpDetectada = "localhost" }
    $HostRed = "${IpDetectada}:${Puerto}"
} elseif ($HostRed -notmatch ":\d+$" -and $Puerto -ne 80 -and $Puerto -ne 443) {
    $HostRed = "${HostRed}:${Puerto}"
}

Write-Host "======================================================================" -ForegroundColor Cyan
Write-Host "  CENABAST - Configuracion Multi-Usuario en Red Local ($HostRed)" -ForegroundColor Cyan
Write-Host "======================================================================" -ForegroundColor Cyan

# 1. Asegurar que .env exista
& python "scripts/init_env.py"

# 2. Actualizar OPENPROJECT_HOST__NAME, ADDITIONAL_HOST_NAMES y COLLABORATIVE_SERVER_URL en .env
$EnvPath = Join-Path $ProjectRoot ".env"
$EnvText = Get-Content $EnvPath -Raw
$EnvText = [regex]::Replace($EnvText, "(?m)^OPENPROJECT_HOST__NAME=.*$", "OPENPROJECT_HOST__NAME=$HostRed")
$EnvText = [regex]::Replace($EnvText, "(?m)^OPENPROJECT_ADDITIONAL__HOST__NAMES=.*$", "OPENPROJECT_ADDITIONAL__HOST__NAMES=web,localhost,localhost:$Puerto,127.0.0.1:$Puerto")
$EnvText = [regex]::Replace($EnvText, "(?m)^COLLABORATIVE_SERVER_URL=.*$", "COLLABORATIVE_SERVER_URL=ws://$HostRed/hocuspocus")
$EnvText = $EnvText -replace "`r`n", "`n"
[System.IO.File]::WriteAllBytes($EnvPath, [System.Text.Encoding]::UTF8.GetBytes($EnvText))
Write-Host "[OK] Archivo .env actualizado para responder en http://$HostRed y http://localhost:$Puerto" -ForegroundColor Green

# 3. Si corre como Administrador en Windows con WSL2, configurar portproxy y Firewall
$IsAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if ($IsAdmin) {
    if (-not (Get-Command docker -ErrorAction SilentlyContinue) -and (Get-Command wsl -ErrorAction SilentlyContinue)) {
        $WslIp = (& wsl hostname -I).Trim().Split(" ")[0]
        if ($WslIp) {
            & netsh interface portproxy delete v4tov4 listenport=$Puerto listenaddress=0.0.0.0 *> $null
            & netsh interface portproxy add v4tov4 listenport=$Puerto listenaddress=0.0.0.0 connectport=$Puerto connectaddress=$WslIp
            Write-Host "[OK] Puente de red Windows -> WSL2 ($WslIp`:$Puerto) habilitado." -ForegroundColor Green
        }
    }
    $RuleName = "OpenProject CENABAST TCP $Puerto"
    Remove-NetFirewallRule -DisplayName $RuleName -ErrorAction SilentlyContinue
    New-NetFirewallRule -DisplayName $RuleName -Direction Inbound -LocalPort $Puerto -Protocol TCP -Action Allow | Out-Null
    Write-Host "[OK] Regla de Firewall de Windows habilitada para puerto TCP $Puerto." -ForegroundColor Green
} else {
    Write-Host "[AVISO] Para permitir conexiones entrantes desde otros PCs de la red, ejecute 'Configurar_Acceso_Red_LAN.bat' con Clic Derecho -> Ejecutar como administrador." -ForegroundColor Yellow
}

Write-Host "[OK] Aplicando cambios en contenedores..." -ForegroundColor Yellow
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $ProjectRoot "iniciar_plataforma.ps1")
Write-Host ""
Write-Host "URL para compartir con todos los usuarios de la red: http://$HostRed" -ForegroundColor Green
