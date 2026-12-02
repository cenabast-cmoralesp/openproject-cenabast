#!/usr/bin/env bash
# ==============================================================================
# CENABAST - Script de Inicio Automatizado de Plataforma OpenProject (Linux/WSL)
# ==============================================================================
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$PROJECT_ROOT"

echo "======================================================================"
echo "  CENABAST - Plataforma Institucional de Gestión de Proyectos"
echo "======================================================================"

echo "[1/5] Verificando disponibilidad de Docker..."
if ! command -v docker >/dev/null 2>&1; then
    echo "[ERROR] No se encontró el binario 'docker' en el PATH." >&2
    exit 1
fi
if ! docker info >/dev/null 2>&1; then
    echo "[ERROR] El demonio de Docker no está activo o el usuario actual no tiene permisos." >&2
    exit 1
fi

PYTHON_BIN="python3"
if ! command -v "$PYTHON_BIN" >/dev/null 2>&1; then
    PYTHON_BIN="python"
fi

echo "[2/5] Verificando configuración y secretos (.env)..."
"$PYTHON_BIN" scripts/init_env.py

echo "[3/5] Verificando activos gráficos institucionales CENABAST..."
if [ ! -f "branding/assets/logo-cenabast-header.png" ] || [ ! -f "branding/assets/favicon.ico" ]; then
    "$PYTHON_BIN" scripts/build_branding_assets.py
else
    echo "  -> Activos gráficos en branding/assets/ verificados."
fi

"$PYTHON_BIN" scripts/ensure_free_port.py

echo "[4/5] Levantando servicios con Docker Compose (up -d --build)..."
docker compose up -d --build

PORT_RAW="$(grep -E '^PORT=' .env | tail -n 1 | cut -d= -f2- | tr -d '"' | tr -d "'" || echo "8080")"
PORT_NUM="${PORT_RAW##*:}"
PORT_NUM="${PORT_NUM:-8080}"
APP_URL="http://localhost:${PORT_NUM}"
HEALTH_URL="${APP_URL}/health_checks/default"

echo "[5/5] Esperando confirmación de salud en ${HEALTH_URL} ..."
READY=0
for _ in $(seq 1 60); do
    if curl -fsS "$HEALTH_URL" >/dev/null 2>&1; then
        READY=1
        break
    fi
    sleep 5
done

if [ "$READY" -eq 1 ]; then
    echo ""
    echo "======================================================================"
    echo "  PLATAFORMA OPENPROJECT CENABAST OPERATIVA AL 100%"
    echo "  URL de Acceso       : ${APP_URL}"
    echo "  Usuario inicial     : admin"
    echo "  Contraseña inicial  : admin (se solicitará cambio en primer ingreso)"
    echo "======================================================================"
else
    echo "[ADVERTENCIA] El servicio sigue inicializando. Consulte 'docker compose ps'."
fi
