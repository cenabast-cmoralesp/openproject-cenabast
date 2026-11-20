#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Inicializador Criptográfico de Entorno (.env) para OpenProject CENABAST.

Crea `.env` a partir de `.env.example` generando secretos aleatorios criptográficamente
seguros (`secrets.token_hex`) para Rails (`SECRET_KEY_BASE`, 64 bytes / 128 hex),
PostgreSQL (`POSTGRES_PASSWORD`) y Hocuspocus (`COLLABORATIVE_SERVER_SECRET`),
garantizando saltos de línea LF limpios compatibles con Docker en Windows y Linux.
"""

from __future__ import annotations

import argparse
import re
import secrets
import sys
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parent.parent
ENV_EXAMPLE_PATH = PROJECT_ROOT / ".env.example"
ENV_PATH = PROJECT_ROOT / ".env"

PLACEHOLDER_TOKENS = {
    "",
    "OVERWRITE_ME",
    "OVERRIDE_ME_PLEASE",
    "GENERAR_CON_INIT_ENV",
    "p4ssw0rd",
    "secret12345",
}


def parse_env_values(content: str) -> dict[str, str]:
    values: dict[str, str] = {}
    for raw_line in content.splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        values[k.strip()] = v.strip().strip('"').strip("'")
    return values


def needs_secret_replacement(val: str | None, min_len: int = 16) -> bool:
    if val is None:
        return True
    cleaned = val.strip()
    return cleaned in PLACEHOLDER_TOKENS or len(cleaned) < min_len


def initialize_env(force: bool = False) -> Path:
    if not ENV_EXAMPLE_PATH.is_file():
        raise FileNotFoundError(f"No existe la plantilla base '{ENV_EXAMPLE_PATH}'.")

    template_text = ENV_EXAMPLE_PATH.read_text(encoding="utf-8")

    if ENV_PATH.is_file() and not force:
        current_text = ENV_PATH.read_text(encoding="utf-8")
        current_vals = parse_env_values(current_text)
        if (
            not needs_secret_replacement(current_vals.get("SECRET_KEY_BASE"), min_len=64)
            and not needs_secret_replacement(current_vals.get("POSTGRES_PASSWORD"), min_len=24)
            and not needs_secret_replacement(current_vals.get("COLLABORATIVE_SERVER_SECRET"), min_len=32)
        ):
            # Asegura formato LF incluso si el archivo fue editado en Windows Notepad
            normalized = current_text.replace("\r\n", "\n")
            if normalized != current_text:
                ENV_PATH.write_bytes(normalized.encode("utf-8"))
            print(f"[OK] Archivo '.env' existente verificado y válido: {ENV_PATH}")
            return ENV_PATH
        source_text = current_text
    else:
        source_text = template_text

    secret_key_base = secrets.token_hex(64)       # 128 caracteres hexadecimales (512 bits)
    postgres_password = secrets.token_hex(20)     # 40 caracteres hexadecimales seguros para URL
    collaborative_secret = secrets.token_hex(32)  # 64 caracteres hexadecimales (256 bits)

    replacements = {
        "SECRET_KEY_BASE": secret_key_base,
        "POSTGRES_PASSWORD": postgres_password,
        "COLLABORATIVE_SERVER_SECRET": collaborative_secret,
    }

    output_lines: list[str] = []
    seen_keys: set[str] = set()

    for raw_line in source_text.splitlines():
        stripped = raw_line.strip()
        if stripped and not stripped.startswith("#") and "=" in stripped:
            key = stripped.split("=", 1)[0].strip()
            seen_keys.add(key)
            if key in replacements:
                current_val = stripped.split("=", 1)[1].strip()
                min_len = 64 if key == "SECRET_KEY_BASE" else 24
                if force or needs_secret_replacement(current_val, min_len=min_len):
                    output_lines.append(f"{key}={replacements[key]}")
                    continue
            if key == "DATABASE_URL" and "${POSTGRES_PASSWORD}" not in stripped:
                # Sincroniza contraseña en DATABASE_URL si tenía literal heredado
                updated_url = re.sub(
                    r"postgres://postgres:[^@]+@db/",
                    "postgres://postgres:${POSTGRES_PASSWORD}@db/",
                    stripped.split("=", 1)[1].strip(),
                )
                output_lines.append(f"DATABASE_URL={updated_url}")
                continue
        output_lines.append(raw_line)

    for key, val in replacements.items():
        if key not in seen_keys:
            output_lines.append(f"{key}={val}")

    final_content = "\n".join(output_lines).rstrip("\n") + "\n"
    ENV_PATH.write_bytes(final_content.encode("utf-8"))
    print(f"[OK] Archivo '.env' generado exitosamente con secretos seguros (LF): {ENV_PATH}")
    return ENV_PATH


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Genera o valida el archivo .env con secretos criptográficos para OpenProject CENABAST."
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="Regenera `.env` desde `.env.example` reemplazando secretos previos.",
    )
    args = parser.parse_args()

    try:
        initialize_env(force=args.force)
    except Exception as exc:
        print(f"[ERROR] No fue posible inicializar '.env': {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
