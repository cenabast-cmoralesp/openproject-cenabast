#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Verificador Inteligente de Disponibilidad de Puerto para OpenProject CENABAST.

Comprueba antes de ejecutar `docker compose up` si el puerto externo configurado en
`.env` (por defecto 8080) está ocupado por otro contenedor Docker ajeno o por otro
proceso del sistema operativo (IPv4 / IPv6). Si detecta conflicto, reasigna de
forma automática y segura al siguiente puerto libre (8081..8099) actualizando
`PORT`, `OPENPROJECT_HOST__NAME` y `COLLABORATIVE_SERVER_URL` en `.env` (preservando
intacto `OPENPROJECT_URL=http://web:8080`).
"""

from __future__ import annotations

import re
import shutil
import socket
import subprocess
import sys
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parent.parent
ENV_PATH = PROJECT_ROOT / ".env"


def run_docker(args: list[str]) -> str:
    try:
        if shutil.which("docker"):
            res = subprocess.run(
                ["docker", *args],
                cwd=str(PROJECT_ROOT),
                capture_output=True,
                text=True,
                timeout=15,
            )
            return res.stdout if res.returncode == 0 else ""
        if shutil.which("wsl"):
            res = subprocess.run(
                ["wsl", "--cd", str(PROJECT_ROOT), "--exec", "docker", *args],
                capture_output=True,
                text=True,
                timeout=15,
            )
            return res.stdout if res.returncode == 0 else ""
    except Exception:
        return ""
    return ""


def get_own_proxy_id() -> str:
    out = run_docker(["compose", "ps", "-q", "proxy"]).strip()
    return out.splitlines()[0].strip()[:12] if out else ""


def get_ports_used_by_other_containers(own_proxy_id: str) -> set[int]:
    used: set[int] = set()
    out = run_docker(["ps", "--format", "{{.ID}}|{{.Ports}}"])
    for line in out.splitlines():
        if "|" not in line:
            continue
        cid, ports_str = line.split("|", 1)
        cid_short = cid.strip()[:12]
        if own_proxy_id and cid_short.startswith(own_proxy_id):
            continue
        for match in re.finditer(r":(\d+)->", ports_str):
            used.add(int(match.group(1)))
    return used


def is_os_port_free(port: int) -> bool:
    # 1. Prueba conexión activa: si algo acepta TCP en localhost:port, está ocupado
    for family, addr in ((socket.AF_INET, "127.0.0.1"), (socket.AF_INET6, "::1")):
        try:
            with socket.socket(family, socket.SOCK_STREAM) as s:
                s.settimeout(0.25)
                if s.connect_ex((addr, port)) == 0:
                    return False
        except OSError:
            pass

    # 2. Prueba bind exclusivo en 0.0.0.0
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
                s.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
            s.bind(("0.0.0.0", port))
    except OSError:
        return False

    return True


def read_configured_port(env_text: str) -> int:
    for line in env_text.splitlines():
        s = line.strip()
        if s.startswith("PORT="):
            raw = s.split("=", 1)[1].strip().strip('"').strip("'")
            m = re.search(r"(\d+)$", raw)
            if m:
                return int(m.group(1))
    return 8080


def update_env_port(env_text: str, new_port: int) -> str:
    updated = re.sub(r"(?m)^PORT=.*$", f"PORT={new_port}", env_text)
    updated = re.sub(
        r"(?m)^(OPENPROJECT_HOST__NAME=[^:\r\n]+):\d+",
        rf"\g<1>:{new_port}",
        updated,
    )
    updated = re.sub(
        r"(?m)^OPENPROJECT_ADDITIONAL__HOST__NAMES=.*$",
        f"OPENPROJECT_ADDITIONAL__HOST__NAMES=web,localhost,127.0.0.1,localhost:8080,localhost:{new_port}",
        updated,
    )
    updated = re.sub(
        r"(?m)^(COLLABORATIVE_SERVER_URL=wss?://[^:/\r\n]+):\d+",
        rf"\g<1>:{new_port}",
        updated,
    )
    return updated.replace("\r\n", "\n")


def main() -> int:
    if not ENV_PATH.is_file():
        return 0

    env_text = ENV_PATH.read_text(encoding="utf-8")
    current_port = read_configured_port(env_text)
    own_proxy_id = get_own_proxy_id()

    # Si nuestro propio proxy ya está corriendo en ese puerto, no hay conflicto
    if own_proxy_id:
        own_running = run_docker(["compose", "ps", "--status", "running", "-q", "proxy"]).strip()
        if own_running:
            print(f"  -> Puerto {current_port} verificado (instancia actual activa).")
            return 0

    other_docker_ports = get_ports_used_by_other_containers(own_proxy_id)
    port_conflict = (current_port in other_docker_ports) or (not is_os_port_free(current_port))

    if not port_conflict:
        print(f"  -> Puerto {current_port} disponible.")
        return 0

    chosen_port: int | None = None
    for candidate in range(8081, 8100):
        if candidate not in other_docker_ports and is_os_port_free(candidate):
            chosen_port = candidate
            break

    if chosen_port is None:
        print(f"[ERROR] El puerto {current_port} y el rango 8081-8099 están ocupados.", file=sys.stderr)
        return 1

    new_text = update_env_port(env_text, chosen_port)
    ENV_PATH.write_bytes(new_text.encode("utf-8"))
    print(
        f"  [AVISO] El puerto {current_port} estaba ocupado por otra aplicación o contenedor; "
        f"se reasignó automáticamente al puerto libre {chosen_port}."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
