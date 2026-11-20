#!/usr/bin/env bash
# ==============================================================================
# CENABAST - Detención Ordenada de Plataforma OpenProject (Linux/WSL)
# Preserva intactos los volúmenes persistentes cenabast_op_pgdata y cenabast_op_assets.
# ==============================================================================
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$PROJECT_ROOT"

echo "[CENABAST] Deteniendo servicios de OpenProject de forma segura (datos preservados)..."
docker compose stop
echo "[OK] Servicios detenidos correctamente. Los volúmenes de datos permanecen intactos."
