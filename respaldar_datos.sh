#!/usr/bin/env bash
# ==============================================================================
# CENABAST - Respaldo en Caliente de Base de Datos PostgreSQL (pg_dump)
# Genera un volcado SQL consistente con marca de tiempo en backups/
# ==============================================================================
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$PROJECT_ROOT"

mkdir -p backups
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
DUMP_FILE="backups/cenabast_openproject_db_${TIMESTAMP}.sql"

echo "[CENABAST] Generando respaldo lógico PostgreSQL en: ${DUMP_FILE} ..."
docker compose exec -T db pg_dump -U postgres -d openproject --clean --if-exists --no-owner > "$DUMP_FILE"

FILE_SIZE="$(wc -c < "$DUMP_FILE" | tr -d ' ')"
if [ "$FILE_SIZE" -lt 1024 ]; then
    echo "[ERROR] El archivo de respaldo generado parece incompleto (${FILE_SIZE} bytes)." >&2
    exit 1
fi

echo "[OK] Respaldo completado exitosamente (${FILE_SIZE} bytes): ${DUMP_FILE}"
