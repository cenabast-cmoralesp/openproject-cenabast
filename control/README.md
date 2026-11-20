# Plano de Control Offline (Respaldo Físico y Migración Mayor PostgreSQL) — CENABAST

Este directorio provee las utilidades de mantenimiento en frío (`docker-compose.control.yml`) heredadas del ecosistema oficial de OpenProject y corregidas para compatibilidad con Docker Compose v2 y PostgreSQL 17.

> **Nota Operativa**: Para respaldos diarios en caliente sin detener el servicio, prefiera utilizar `.\respaldar_datos.ps1` (Windows) o `bash respaldar_datos.sh` (Linux), los cuales ejecutan `pg_dump` transaccional sin ventana de indisponibilidad.

## Respaldo Físico Completo en Frío (Base de Datos + Adjuntos)

```bash
docker compose down
docker compose -f docker-compose.yml -f docker-compose.control.yml build
docker compose -f docker-compose.yml -f docker-compose.control.yml run --rm backup
docker compose up -d
```

Los archivos comprimidos `.tar.gz` quedarán disponibles en el directorio `./backups/`.

## Actualización Mayor de Motor PostgreSQL (`pg_upgrade`)

En caso de migrar un volumen heredado desde PostgreSQL 13 hacia PostgreSQL 17:

```bash
docker compose down
docker compose -f docker-compose.yml -f docker-compose.control.yml build
docker compose -f docker-compose.yml -f docker-compose.control.yml run --rm backup
docker compose -f docker-compose.yml -f docker-compose.control.yml run --rm upgrade
docker compose up -d --build
```
