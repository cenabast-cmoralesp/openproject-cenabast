# ==============================================================================
# CENABAST - Script de Inicio Automatizado de Plataforma OpenProject (Windows)
# Soporta Docker Desktop nativo en Windows y Docker Engine CE sobre WSL2.
# ==============================================================================
param(
    [switch]$AbrirNavegador
)

$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $ProjectRoot

Write-Host "======================================================================" -ForegroundColor Cyan
Write-Host "  CENABAST - Plataforma Institucional de Gestion de Proyectos" -ForegroundColor Cyan
Write-Host "======================================================================" -ForegroundColor Cyan

function Invoke-DockerCompose {
    if (Get-Command docker -ErrorAction SilentlyContinue) {
        & docker compose @args
    } elseif (Get-Command wsl -ErrorAction SilentlyContinue) {
        & wsl --cd $ProjectRoot --exec docker compose @args
    } else {
        throw "No se detecto Docker en Windows ni en WSL2."
    }
    if ($LASTEXITCODE -ne 0) {
        throw "El comando 'docker compose $($args -join ' ')' finalizo con codigo $LASTEXITCODE."
    }
}

# 1. Verificar disponibilidad del motor Docker
Write-Host "[1/5] Verificando disponibilidad de Docker..." -ForegroundColor Yellow
if (Get-Command docker -ErrorAction SilentlyContinue) {
    & docker info *> $null
    if ($LASTEXITCODE -ne 0) {
        throw "Docker esta instalado en Windows pero el demonio no responde. Inicie Docker Desktop."
    }
    Write-Host "  -> Motor Docker nativo en Windows detectado." -ForegroundColor Green
} elseif (Get-Command wsl -ErrorAction SilentlyContinue) {
    & wsl --exec docker info *> $null
    if ($LASTEXITCODE -ne 0) {
        Write-Host "  -> Iniciando servicio Docker dentro de WSL2..." -ForegroundColor Yellow
        & wsl -u root systemctl start docker
    }
    # Mantiene activa la VM de WSL2 frente al idle-timeout de Windows 11 mientras corra el stack
    $ExistingKeepAlive = Get-CimInstance Win32_Process -Filter "Name = 'wsl.exe'" -ErrorAction SilentlyContinue |
        Where-Object { $_.CommandLine -match "sleep infinity" }
    if (-not $ExistingKeepAlive) {
        Start-Process -FilePath "wsl.exe" -ArgumentList "--exec", "sleep", "infinity" -WindowStyle Hidden | Out-Null
    }
    Write-Host "  -> Motor Docker Engine CE sobre WSL2 activo (keep-alive habilitado)." -ForegroundColor Green
} else {
    throw "No se encontro Docker ni WSL2 en este equipo."
}

# 2. Inicializar archivo .env con secretos criptograficos si no existe
Write-Host "[2/5] Verificando configuracion y secretos (.env)..." -ForegroundColor Yellow
& python "scripts/init_env.py"
if ($LASTEXITCODE -ne 0) { throw "Fallo la inicializacion de .env" }

# 3. Verificar o regenerar activos graficos institucionales CENABAST
$HeaderLogo = Join-Path $ProjectRoot "branding/assets/logo-cenabast-header.png"
$Favicon = Join-Path $ProjectRoot "branding/assets/favicon.ico"
Write-Host "[3/5] Verificando activos graficos institucionales CENABAST..." -ForegroundColor Yellow
if (-not (Test-Path $HeaderLogo) -or -not (Test-Path $Favicon)) {
    & python "scripts/build_branding_assets.py"
    if ($LASTEXITCODE -ne 0) { throw "Fallo la generacion de activos de marca CENABAST." }
} else {
    Write-Host "  -> Activos graficos en branding/assets/ presentes y listos." -ForegroundColor Green
}

function Test-TcpPortAvailable {
    param([int]$Port)
    $listener = $null
    try {
        $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Any, $Port)
        $listener.Start()
        return $true
    } catch {
        return $false
    } finally {
        if ($listener) { $listener.Stop() }
    }
}

# 3.5. Verificar que el puerto en .env este libre (si otro programa/contenedor ocupa 8080, reasigna automatico)
$EnvPath = Join-Path $ProjectRoot ".env"
$PortValue = "8080"
foreach ($line in (Get-Content $EnvPath)) {
    if ($line -match "^PORT=(.+)$") {
        $rawPort = $Matches[1].Trim().Trim('"').Trim("'")
        if ($rawPort -match "(\d+)$") { $PortValue = $Matches[1] }
    }
}

$OwnProxyRunning = ""
if (Get-Command docker -ErrorAction SilentlyContinue) {
    $OwnProxyRunning = (& docker compose ps --status running -q proxy 2>$null) -join ""
} elseif (Get-Command wsl -ErrorAction SilentlyContinue) {
    $OwnProxyRunning = (& wsl --cd $ProjectRoot --exec docker compose ps --status running -q proxy 2>$null) -join ""
}

if (-not $OwnProxyRunning.Trim() -and -not (Test-TcpPortAvailable -Port ([int]$PortValue))) {
    $NewPort = $null
    for ($candidate = 8081; $candidate -le 8099; $candidate++) {
        if (Test-TcpPortAvailable -Port $candidate) {
            $NewPort = $candidate
            break
        }
    }
    if ($NewPort) {
        Write-Host "  [AVISO] El puerto $PortValue ya esta ocupado en este PC por otro programa o contenedor." -ForegroundColor Yellow
        Write-Host "  -> Reasignando automaticamente al puerto libre $NewPort en .env ..." -ForegroundColor Cyan
        $EnvRaw = Get-Content $EnvPath -Raw
        $EnvRaw = [regex]::Replace($EnvRaw, "(?m)^PORT=.*$", "PORT=$NewPort")
        $EnvRaw = [regex]::Replace($EnvRaw, "(?m)^(OPENPROJECT_HOST__NAME=[^:\r\n]+):\d+", "`$1:$NewPort")
        $EnvRaw = [regex]::Replace($EnvRaw, "(?m)^(COLLABORATIVE_SERVER_URL=wss?://[^:/\r\n]+):\d+", "`$1:$NewPort")
        $EnvRaw = $EnvRaw -replace "`r`n", "`n"
        [System.IO.File]::WriteAllBytes($EnvPath, [System.Text.Encoding]::UTF8.GetBytes($EnvRaw))
        $PortValue = "$NewPort"
    }
}

# 4. Construir proxy e iniciar todos los servicios del ecosistema
Write-Host "[4/5] Levantando servicios con Docker Compose (up --detach --build) en puerto $PortValue..." -ForegroundColor Yellow
Invoke-DockerCompose up --detach --build

# 5. Validar respuesta HTTP del endpoint de salud
$AppUrl = "http://localhost:$PortValue"
$HealthUrl = "$AppUrl/health_checks/default"

Write-Host "[5/5] Verificando salud integral en $HealthUrl ..." -ForegroundColor Yellow
$Ready = $false
for ($i = 1; $i -le 60; $i++) {
    try {
        $resp = Invoke-WebRequest -Uri $HealthUrl -UseBasicParsing -TimeoutSec 5
        if ($resp.StatusCode -eq 200) {
            $Ready = $true
            break
        }
    } catch {
        Start-Sleep -Seconds 5
    }
}

if (-not $Ready) {
    Write-Warning "La plataforma aun esta completando tareas iniciales. Revise con 'docker compose ps'."
} else {
    Write-Host ""
    Write-Host "======================================================================" -ForegroundColor Green
    Write-Host "  PLATAFORMA OPENPROJECT CENABAST OPERATIVA AL 100%" -ForegroundColor Green
    Write-Host "  URL de Acceso       : $AppUrl" -ForegroundColor White
    Write-Host "  Usuario inicial     : admin" -ForegroundColor White
    Write-Host "  Contrasena inicial  : admin (se solicitara cambio en primer ingreso)" -ForegroundColor White
    Write-Host "======================================================================" -ForegroundColor Green
    if ($AbrirNavegador) {
        Start-Process $AppUrl
    }
}
