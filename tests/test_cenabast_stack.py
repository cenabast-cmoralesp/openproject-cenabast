#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Suite Automatizada de Aseguramiento de Calidad (QA) - OpenProject CENABAST.

Valida de extremo a extremo:
  1. Sintaxis y resolución limpia de Docker Compose (`docker compose config --quiet`).
  2. Seguridad criptográfica, idioma, zona horaria y volúmenes nombrados en `.env`.
  3. Integridad geométrica, formato y transparencia RGBA de los activos en `branding/assets/`.
  4. Paleta oficial de 7 colores CENABAST, sintaxis CSS y reglas de contraste WCAG 2.1 AA/AAA.
  5. Normalización multiplataforma de saltos de línea LF (`\n`, cero CRLF).
  6. Salud dinámica de contenedores (`db`, `cache`, `seeder`, `web`, `worker`, `cron`, `hocuspocus`, `proxy`, `autoheal`).
  7. Respuesta HTTP 200, inyección HTML `sub_filter`, tipos MIME y cumplimiento `Content-Security-Policy` (CSP).
  8. Integración funcional de API v3 (`/api/v3`) y flujo real de autenticación HTTP sin error CSRF `422`.
  9. Limpieza de logs operativos en todos los contenedores del ecosistema.

Ejecución:
  pytest -v tests/test_cenabast_stack.py
  o bien:
  python tests/test_cenabast_stack.py
"""

from __future__ import annotations

import json
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

import pytest
import requests
from PIL import Image


PROJECT_ROOT = Path(__file__).resolve().parent.parent
ENV_FILE = PROJECT_ROOT / ".env"
GITIGNORE_FILE = PROJECT_ROOT / ".gitignore"
GITATTRIBUTES_FILE = PROJECT_ROOT / ".gitattributes"
COMPOSE_FILE = PROJECT_ROOT / "docker-compose.yml"
NGINX_CONF = PROJECT_ROOT / "docker" / "proxy" / "nginx.conf"
THEME_CSS = PROJECT_ROOT / "branding" / "cenabast-theme.css"
BRANDING_JS = PROJECT_ROOT / "branding" / "cenabast-branding.js"
ASSETS_DIR = PROJECT_ROOT / "branding" / "assets"

EXPECTED_PALETTE_HEX = [
    "#1A73BA",  # Azul institucional
    "#E43342",  # Rojo institucional
    "#FFFFFF",  # Blanco
    "#000000",  # Negro
    "#026BB1",  # Azul anterior (hover/active)
    "#7DBEDC",  # Celeste (foco/indicador/badge secundario)
    "#E53843",  # Rojo anterior (hover/active destructivo)
]


# ==============================================================================
# Utilidades auxiliares multiplataforma (Windows Docker Desktop / WSL2 / Linux)
# ==============================================================================

def run_docker_cmd(args: list[str], timeout: int = 60) -> subprocess.CompletedProcess[str]:
    """Ejecuta `docker ...` en el directorio del proyecto soportando Windows y WSL2."""
    if shutil.which("docker"):
        cmd = ["docker", *args]
        return subprocess.run(
            cmd,
            cwd=str(PROJECT_ROOT),
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=timeout,
        )
    if shutil.which("wsl"):
        cmd = ["wsl", "--cd", str(PROJECT_ROOT), "--exec", "docker", *args]
        return subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=timeout,
        )
    raise RuntimeError("No se encontró Docker nativo ni WSL2 para ejecutar comandos de contenedor.")


def parse_env_file(path: Path) -> dict[str, str]:
    values: dict[str, str] = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or "=" not in stripped:
            continue
        k, v = stripped.split("=", 1)
        values[k.strip()] = v.strip().strip('"').strip("'")
    return values


def get_base_url() -> str:
    env_vals = parse_env_file(ENV_FILE) if ENV_FILE.is_file() else {}
    raw_port = env_vals.get("PORT", "8080")
    port = raw_port.split(":")[-1] if ":" in raw_port else raw_port
    return f"http://localhost:{port}"


def relative_luminance(hex_color: str) -> float:
    h = hex_color.lstrip("#")
    rgb = [int(h[i : i + 2], 16) / 255.0 for i in (0, 2, 4)]
    lin = [c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4 for c in rgb]
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]


def contrast_ratio(hex1: str, hex2: str) -> float:
    l1, l2 = relative_luminance(hex1), relative_luminance(hex2)
    lighter, darker = max(l1, l2), min(l1, l2)
    return (lighter + 0.05) / (darker + 0.05)


# ==============================================================================
# 7.1. PRUEBAS ESTÁTICAS Y DE CONFIGURACIÓN
# ==============================================================================

def test_01_docker_compose_config_valid() -> None:
    """Verifica que `docker compose config --quiet` finaliza con código 0 y cero warnings."""
    res = run_docker_cmd(["compose", "config", "--quiet"])
    assert res.returncode == 0, f"Fallo en docker compose config: {res.stderr}"
    assert res.stderr.strip() == "", f"Advertencias inesperadas en docker-compose.yml: {res.stderr}"


def test_02_env_security_and_regional_settings() -> None:
    """Verifica existencia y parámetros críticos de seguridad, idioma y volúmenes en `.env`."""
    assert ENV_FILE.is_file(), "El archivo .env no existe."
    assert GITIGNORE_FILE.is_file(), "El archivo .gitignore no existe."
    gitignore_lines = [ln.strip() for ln in GITIGNORE_FILE.read_text(encoding="utf-8").splitlines()]
    assert ".env" in gitignore_lines, ".env debe estar protegido en .gitignore."

    env_vals = parse_env_file(ENV_FILE)
    secret = env_vals.get("SECRET_KEY_BASE", "")
    assert len(secret) >= 64, f"SECRET_KEY_BASE inseguro (longitud {len(secret)} < 64)."
    assert secret not in {"OVERWRITE_ME", "GENERAR_CON_INIT_ENV"}, "SECRET_KEY_BASE conserva valor placeholder."

    collab_secret = env_vals.get("COLLABORATIVE_SERVER_SECRET", "")
    assert len(collab_secret) >= 32, "COLLABORATIVE_SERVER_SECRET debe tener al menos 32 caracteres."

    assert env_vals.get("OPENPROJECT_HTTPS", "").lower() == "false", "OPENPROJECT_HTTPS debe ser false en local/QA."
    assert env_vals.get("OPENPROJECT_DEFAULT__LANGUAGE") == "es", "El idioma por defecto debe ser 'es'."
    assert env_vals.get("TZ") == "America/Santiago", "La zona horaria debe ser 'America/Santiago'."
    assert "CENABAST" in env_vals.get("OPENPROJECT_APP__TITLE", ""), "Título institucional CENABAST faltante."
    assert env_vals.get("PGDATA") == "cenabast_op_pgdata", "PGDATA debe usar el volumen nombrado cenabast_op_pgdata."
    assert env_vals.get("OPDATA") == "cenabast_op_assets", "OPDATA debe usar el volumen nombrado cenabast_op_assets."

    compose_text = COMPOSE_FILE.read_text(encoding="utf-8")
    assert "OPENPROJECT_SMTP__" not in compose_text, (
        "No deben definirse variables OPENPROJECT_SMTP__* en docker-compose.yml "
        "para no bloquear la configuración de correo en la UI administrativa."
    )


def test_03_branding_assets_integrity() -> None:
    """Verifica con Pillow existencia, formato, dimensiones exactas y canal alfa RGBA de los activos."""
    expected_pngs = {
        "logo_cenabast_original.png": (1600, 1600),
        "logo-cenabast-seal.png": (128, 128),
        "logo-cenabast-mobile.png": (88, 88),
        "logo-cenabast-login.png": (240, 240),
        "apple-touch-icon.png": (180, 180),
    }

    for filename, expected_size in expected_pngs.items():
        asset_path = ASSETS_DIR / filename
        assert asset_path.is_file(), f"Falta el activo gráfico obligatorio: {filename}"
        with Image.open(asset_path) as img:
            img.verify()
        with Image.open(asset_path) as img:
            assert img.format == "PNG", f"{filename} no es un PNG válido."
            assert img.mode == "RGBA", f"{filename} debe preservar modo RGBA (actual: {img.mode})."
            assert img.size == expected_size, f"{filename} tiene tamaño {img.size}, esperado {expected_size}."
            # Esquina superior izquierda transparente en sellos circulares
            corner_alpha = img.getpixel((0, 0))[3]
            assert corner_alpha == 0, f"{filename} perdió la transparencia en la esquina exterior (alpha={corner_alpha})."

    # Verificación del lockup horizontal de cabecera (@2x altura exacta 88px)
    header_path = ASSETS_DIR / "logo-cenabast-header.png"
    assert header_path.is_file(), "Falta logo-cenabast-header.png"
    with Image.open(header_path) as h_img:
        assert h_img.format == "PNG"
        assert h_img.mode == "RGBA"
        w, h = h_img.size
        assert h == 88, f"logo-cenabast-header.png debe tener 88px de altura exacta (@2x), tiene {h}px."
        assert 260 <= w <= 520, f"Ancho proporcional inesperado en logo-cenabast-header.png: {w}px."
        assert h_img.getpixel((0, 0))[3] == 0, "logo-cenabast-header.png debe tener fondo transparente."

    # Verificación de favicon.ico multi-resolución
    favicon_path = ASSETS_DIR / "favicon.ico"
    assert favicon_path.is_file(), "Falta favicon.ico"
    with Image.open(favicon_path) as ico:
        assert ico.format == "ICO"
        ico_sizes = set(ico.info.get("sizes", set()))
        for req_size in {(16, 16), (32, 32), (48, 48)}:
            assert req_size in ico_sizes, f"favicon.ico no incluye la resolución {req_size} (tiene {ico_sizes})."


def test_04_theme_css_palette_syntax_and_wcag() -> None:
    """Verifica presencia de los 7 colores CENABAST, balance de llaves CSS y reglas WCAG."""
    assert THEME_CSS.is_file(), "Falta branding/cenabast-theme.css"
    css_raw = THEME_CSS.read_text(encoding="utf-8")
    css_upper = css_raw.upper()

    for hex_code in EXPECTED_PALETTE_HEX:
        assert hex_code in css_upper, f"El color institucional {hex_code} no está presente en cenabast-theme.css"

    # Eliminar comentarios CSS antes de auditar balance de llaves y bloques
    css_clean = re.sub(r"/\*.*?\*/", "", css_raw, flags=re.DOTALL)
    open_braces = css_clean.count("{")
    close_braces = css_clean.count("}")
    assert open_braces > 0 and open_braces == close_braces, (
        f"Sintaxis CSS desbalanceada: {open_braces} llaves abiertas vs {close_braces} cerradas."
    )

    # Regla estricta WCAG: prohibido combinar fondo #7DBEDC con texto blanco #FFFFFF
    rule_blocks = re.findall(r"\{([^{}]*)\}", css_clean)
    for block in rule_blocks:
        has_sky_bg = bool(re.search(r"background(?:-color)?\s*:\s*#7DBEDC\b", block, flags=re.IGNORECASE))
        if has_sky_bg:
            has_white_fg = bool(re.search(r"(?<![-\w])color\s*:\s*#FFFFFF\b", block, flags=re.IGNORECASE))
            assert not has_white_fg, "Violación WCAG detectada: prohibido usar texto #FFFFFF sobre fondo #7DBEDC."
            has_black_fg = bool(re.search(r"(?<![-\w])color\s*:\s*#000000\b", block, flags=re.IGNORECASE))
            assert has_black_fg, "Todo bloque con fondo sólido #7DBEDC debe declarar explícitamente color: #000000."

    # Verificación matemática de ratios de contraste WCAG 2.1
    assert contrast_ratio("#1A73BA", "#FFFFFF") >= 4.5
    assert contrast_ratio("#026BB1", "#FFFFFF") >= 4.5
    assert contrast_ratio("#7DBEDC", "#000000") >= 7.0


def test_05_lf_line_endings_compliance() -> None:
    """Verifica que .gitattributes existe y que scripts Linux y nginx.conf usan exclusivamente LF."""
    assert GITATTRIBUTES_FILE.is_file(), "Falta .gitattributes en la raíz del proyecto."
    gitattr_text = GITATTRIBUTES_FILE.read_text(encoding="utf-8")
    assert "eol=lf" in gitattr_text

    files_to_check = [
        NGINX_CONF,
        COMPOSE_FILE,
        ENV_FILE,
        PROJECT_ROOT / "proxy" / "Dockerfile",
        *PROJECT_ROOT.rglob("*.sh"),
    ]
    for path in files_to_check:
        assert path.is_file(), f"Archivo esperado no encontrado: {path}"
        raw_bytes = path.read_bytes()
        assert b"\r\n" not in raw_bytes, f"Se detectaron saltos CRLF (\\r\\n) en archivo crítico Linux: {path}"


# ==============================================================================
# 7.2. PRUEBAS DINÁMICAS END-TO-END CONTRA CONTENEDORES EN EJECUCIÓN
# ==============================================================================

def _inspect_compose_containers() -> dict[str, dict]:
    """Obtiene el mapa `{service_name: docker_inspect_dict}` de todos los contenedores del proyecto."""
    ps_res = run_docker_cmd(["compose", "ps", "-a", "-q"])
    assert ps_res.returncode == 0, f"Error consultando docker compose ps: {ps_res.stderr}"
    container_ids = [cid.strip() for cid in ps_res.stdout.splitlines() if cid.strip()]
    if not container_ids:
        return {}

    insp_res = run_docker_cmd(["inspect", *container_ids])
    assert insp_res.returncode == 0, f"Error en docker inspect: {insp_res.stderr}"
    items = json.loads(insp_res.stdout)
    by_service: dict[str, dict] = {}
    for item in items:
        svc = item.get("Config", {}).get("Labels", {}).get("com.docker.compose.service", "")
        if svc:
            by_service[svc] = item
    return by_service


def test_06_containers_running_healthy_and_seeder_completed() -> None:
    """Espera de forma controlada y valida salud y RestartCount == 0 en todo el stack."""
    deadline = time.time() + 300
    expected_running = {"db", "cache", "web", "worker", "cron", "hocuspocus", "proxy", "autoheal"}
    expected_healthy = {"db", "cache", "web", "proxy"}

    last_snapshot: dict[str, str] = {}
    while time.time() < deadline:
        services = _inspect_compose_containers()
        last_snapshot = {
            svc: (
                f"status={info['State']['Status']},"
                f"health={info['State'].get('Health', {}).get('Status', 'n/a')},"
                f"exit={info['State'].get('ExitCode')},"
                f"restarts={info.get('RestartCount', 0)}"
            )
            for svc, info in services.items()
        }

        seeder_ok = (
            "seeder" in services
            and services["seeder"]["State"]["Status"] == "exited"
            and services["seeder"]["State"]["ExitCode"] == 0
        )
        running_ok = all(
            svc in services and services[svc]["State"]["Status"] == "running"
            for svc in expected_running
        )
        healthy_ok = all(
            svc in services and services[svc]["State"].get("Health", {}).get("Status") == "healthy"
            for svc in expected_healthy
        )

        if seeder_ok and running_ok and healthy_ok:
            for svc in expected_running:
                restarts = services[svc].get("RestartCount", 0)
                assert restarts == 0, f"El servicio '{svc}' registró reinicios inesperados (RestartCount={restarts})."
            return

        time.sleep(5)

    pytest.fail(f"Tiempo agotado esperando salud completa del stack. Estado actual: {last_snapshot}")


def test_07_http_health_and_html_injection() -> None:
    """Verifica HTTP 200 en `/health_checks/default`, `/` y `/login`, e inyección `sub_filter`."""
    base_url = get_base_url()

    r_health = requests.get(f"{base_url}/health_checks/default", timeout=15)
    assert r_health.status_code == 200, f"Health check falló con HTTP {r_health.status_code}"

    for endpoint in ["/", "/login"]:
        resp = requests.get(f"{base_url}{endpoint}", timeout=20, allow_redirects=True)
        assert resp.status_code == 200, f"GET {endpoint} devolvió HTTP {resp.status_code}"
        html = resp.text
        assert "/cenabast-branding/cenabast-theme.css" in html, f"Falta inyección de cenabast-theme.css en {endpoint}"
        assert "/cenabast-branding/cenabast-branding.js" in html, f"Falta inyección de cenabast-branding.js en {endpoint}"
        assert "/cenabast-branding/assets/favicon.ico" in html, f"Falta inyección de favicon.ico en {endpoint}"
        assert "/cenabast-branding/assets/apple-touch-icon.png" in html, f"Falta apple-touch-icon.png en {endpoint}"


def test_08_branding_static_endpoints_and_mime_types() -> None:
    """Verifica HTTP 200 y tipos MIME exactos de los activos servidos por Nginx."""
    base_url = get_base_url()
    checks = [
        ("/cenabast-branding/cenabast-theme.css", "text/css"),
        ("/cenabast-branding/cenabast-branding.js", "application/javascript"),
        ("/cenabast-branding/assets/logo-cenabast-header.png", "image/png"),
        ("/cenabast-branding/assets/logo-cenabast-login.png", "image/png"),
        ("/cenabast-branding/assets/logo-cenabast-mobile.png", "image/png"),
        ("/cenabast-branding/assets/favicon.ico", "image/x-icon"),
    ]

    for route, expected_mime in checks:
        resp = requests.get(f"{base_url}{route}", timeout=10)
        assert resp.status_code == 200, f"GET {route} falló con HTTP {resp.status_code}"
        ctype = resp.headers.get("Content-Type", "").lower()
        assert expected_mime in ctype, f"MIME incorrecto en {route}: '{ctype}' (esperado '{expected_mime}')"
        assert len(resp.content) > 100, f"Contenido vacío o truncado en {route}"


def test_09_csp_headers_allow_cenabast_branding() -> None:
    """Verifica que Content-Security-Policy permite `/cenabast-branding/` bajo `'self'` sin bloqueos."""
    base_url = get_base_url()
    resp = requests.get(f"{base_url}/login", timeout=15)
    assert resp.status_code == 200

    csp = resp.headers.get("Content-Security-Policy", "")
    assert csp, "La respuesta de /login no incluye cabecera Content-Security-Policy."
    assert "'strict-dynamic'" not in csp, "CSP contiene 'strict-dynamic', lo cual bloquearía scripts bajo 'self'."

    directives: dict[str, str] = {}
    for part in csp.split(";"):
        tokens = part.strip().split(None, 1)
        if len(tokens) == 2:
            directives[tokens[0].lower()] = tokens[1]

    for directive_name in ("default-src", "style-src", "script-src", "img-src"):
        effective = directives.get(directive_name, directives.get("default-src", ""))
        assert "'self'" in effective, f"La directiva CSP '{directive_name}' no autoriza 'self': {effective}"

    # style-src no debe tener nonce que invalide 'unsafe-inline' de estilos de componentes OpenProject
    style_src = directives.get("style-src", "")
    assert "'nonce-" not in style_src, f"style-src contiene nonce bloqueante inesperado: {style_src}"


def test_10_api_v3_and_csrf_login_flow() -> None:
    """Verifica `/api/v3` JSON (`_type: Root`) y autenticación HTTP real sin bloqueo CSRF."""
    base_url = get_base_url()

    # 1. Endpoint público de configuración API v3 (sin autenticación)
    cfg_resp = requests.get(f"{base_url}/api/v3/configuration", headers={"Accept": "application/json"}, timeout=15)
    assert cfg_resp.status_code == 200, f"GET /api/v3/configuration devolvió HTTP {cfg_resp.status_code}"
    cfg_json = cfg_resp.json()
    assert cfg_json.get("_type") == "Configuration"

    # 2. Verificación de /api/v3 Root autenticado mediante token API efímero (preserva sesión del usuario)
    runner_create = (
        "u = User.find_by!(login: 'admin'); "
        "t = Token::API.create!(user: u); "
        "puts [t.id, t.plain_value].join(':')"
    )
    tok_res = run_docker_cmd(["compose", "exec", "-T", "web", "bundle", "exec", "rails", "runner", runner_create], timeout=90)
    assert tok_res.returncode == 0, f"No se pudo generar token API temporal de prueba: {tok_res.stderr}"
    tok_id, api_key = tok_res.stdout.strip().splitlines()[-1].strip().split(":", 1)

    try:
        api_resp = requests.get(
            f"{base_url}/api/v3",
            auth=("apikey", api_key),
            headers={"Accept": "application/json"},
            timeout=15,
        )
        assert api_resp.status_code == 200, f"GET /api/v3 autenticado devolvió HTTP {api_resp.status_code}"
        payload = api_resp.json()
        assert payload.get("_type") == "Root", f"Respuesta inesperada en /api/v3: {payload}"
        assert "CENABAST" in payload.get("instanceName", ""), (
            f"instanceName en /api/v3 no refleja el título institucional CENABAST: {payload.get('instanceName')}"
        )
    finally:
        runner_cleanup = f"Token::API.find_by(id: {tok_id})&.destroy"
        run_docker_cmd(["compose", "exec", "-T", "web", "bundle", "exec", "rails", "runner", runner_cleanup], timeout=60)

    # 3. Verificación real de sesión HTTP + CSRF token en /login con credenciales iniciales admin/admin
    session = requests.Session()
    login_get = session.get(f"{base_url}/login", timeout=15)
    assert login_get.status_code == 200

    for cookie in session.cookies:
        assert not cookie.secure, (
            f"La cookie '{cookie.name}' tiene el flag Secure activo en HTTP, lo que rompería el login CSRF."
        )

    token_match = re.search(r'name="authenticity_token"\s+value="([^"]+)"', login_get.text)
    assert token_match, "No se encontró authenticity_token en el formulario /login."
    csrf_token = token_match.group(1)

    login_post = session.post(
        f"{base_url}/login",
        data={
            "authenticity_token": csrf_token,
            "username": "admin",
            "password": "admin",
        },
        allow_redirects=False,
        timeout=15,
    )
    assert login_post.status_code not in (500, 502, 503), (
        f"Error de servidor/proxy durante POST /login: HTTP {login_post.status_code}"
    )
    assert "InvalidAuthenticityToken" not in login_post.text
    assert "Token de autenticidad" not in login_post.text
    # Acepta tanto clave inicial (Cambiar contraseña) como clave ya personalizada por el administrador
    assert (
        login_post.status_code in (200, 302, 303)
        or "Cambiar contrase" in login_post.text
        or 'id="login-form"' in login_post.text
    ), f"Respuesta inesperada en validación CSRF de /login (HTTP {login_post.status_code})."


def test_11_container_logs_free_of_fatal_errors() -> None:
    """Inspecciona las últimas 100 líneas de logs de todos los servicios descartando fallos fatales."""
    services = ["db", "cache", "seeder", "web", "worker", "cron", "hocuspocus", "proxy", "autoheal"]
    fatal_patterns = [
        r"FATAL:(?!\s+terminating connection due to administrator command)",
        r"PANIC:",
        r"\[emerg\]",
        r"InvalidAuthenticityToken",
        r"SecretKeyBase",
    ]

    for svc in services:
        log_res = run_docker_cmd(["compose", "logs", "--tail=100", svc])
        assert log_res.returncode == 0, f"No se pudieron leer logs de {svc}: {log_res.stderr}"
        combined = log_res.stdout + "\n" + log_res.stderr
        for pat in fatal_patterns:
            assert not re.search(pat, combined), f"Se detectó patrón crítico '{pat}' en logs de '{svc}'."


def test_12_cleanroom_carteras_and_team_planner_endpoints() -> None:
    """Verifica servicio HTTP 200, MIME y CSP de los módulos clean-room Carteras y Planificador."""
    base_url = get_base_url()
    endpoints = [
        ("/cenabast-branding/modulos/carteras.html", "text/html"),
        ("/cenabast-branding/modulos/planificador.html", "text/html"),
        ("/cenabast-branding/modulos/compartidos.html", "text/html"),
        ("/cenabast-branding/modulos/plantillas-reuniones.html", "text/html"),
        ("/cenabast-branding/modulos/modulos.css", "text/css"),
        ("/cenabast-branding/modulos/cenabast-api.js", "application/javascript"),
        ("/cenabast-branding/modulos/carteras.js", "application/javascript"),
        ("/cenabast-branding/modulos/planificador.js", "application/javascript"),
        ("/cenabast-branding/modulos/compartidos.js", "application/javascript"),
        ("/cenabast-branding/modulos/plantillas-reuniones.js", "application/javascript"),
    ]
    for route, mime in endpoints:
        resp = requests.get(f"{base_url}{route}", timeout=10)
        assert resp.status_code == 200, f"GET {route} falló con HTTP {resp.status_code}"
        ctype = resp.headers.get("Content-Type", "").lower()
        assert mime in ctype, f"MIME inesperado en {route}: {ctype}"
        csp = resp.headers.get("Content-Security-Policy", "")
        assert "'self'" in csp, f"Falta directiva CSP 'self' en {route}"

    # Verifica que cenabast-branding.js conecte todas las rutas bloqueadas y limpie ruido Enterprise
    js_resp = requests.get(f"{base_url}/cenabast-branding/cenabast-branding.js", timeout=10)
    for expected_hook in (
        "/cenabast-branding/modulos/carteras.html",
        "/cenabast-branding/modulos/planificador.html",
        "/cenabast-branding/modulos/compartidos.html",
        "/cenabast-branding/modulos/plantillas-reuniones.html",
        "/share_upsell",
        "/meetings/templates",
        "/resource_planners",
    ):
        assert expected_hook in js_resp.text, f"Falta hook '{expected_hook}' en cenabast-branding.js"

    css_resp = requests.get(f"{base_url}/cenabast-branding/cenabast-theme.css", timeout=10)
    assert "octicon-op-enterprise-addons" in css_resp.text
    assert "upsell-colored" in css_resp.text


def test_13_api_v3_portfolio_and_planner_crud_integration() -> None:
    """Verifica el ciclo real CRUD sobre /api/v3 usado por Carteras y Planificador de Equipos."""
    base_url = get_base_url()
    runner_create = (
        "u = User.find_by!(login: 'admin'); "
        "t = Token::API.create!(user: u); "
        "puts [u.id, t.id, t.plain_value].join(':')"
    )
    tok_res = run_docker_cmd(["compose", "exec", "-T", "web", "bundle", "exec", "rails", "runner", runner_create], timeout=90)
    assert tok_res.returncode == 0, f"Error creando token API QA: {tok_res.stderr}"
    user_id, tok_id, api_key = tok_res.stdout.strip().splitlines()[-1].strip().split(":", 2)

    auth = ("apikey", api_key)
    headers = {
        "Accept": "application/hal+json, application/json",
        "Content-Type": "application/json",
        "X-Requested-With": "XMLHttpRequest",
    }
    created_project_id: int | None = None

    try:
        # 1. Crear Cartera de prueba vía POST /api/v3/projects
        pf_resp = requests.post(
            f"{base_url}/api/v3/projects",
            auth=auth,
            headers=headers,
            json={
                "name": "Cartera QA Automatizada CENABAST",
                "identifier": f"cartera-qa-{int(time.time())}",
                "active": True,
                "public": False,
                "description": {"raw": "Validación E2E módulo Carteras"},
                "_links": {"status": {"href": "/api/v3/project_statuses/on_track"}},
            },
            timeout=20,
        )
        assert pf_resp.status_code == 201, f"Fallo POST /api/v3/projects: {pf_resp.status_code} {pf_resp.text}"
        created_project_id = pf_resp.json()["id"]

        # 2. Incorporar integrante al equipo del proyecto vía POST /api/v3/memberships (como hace ensureProjectMember)
        roles_resp = requests.get(
            f'{base_url}/api/v3/roles?filters=[{{"unit":{{"operator":"=","values":["project"]}}}}]',
            auth=auth,
            timeout=15,
        )
        assert roles_resp.status_code == 200
        role_elements = roles_resp.json()["_embedded"]["elements"]
        chosen_role = next(
            (r for r in role_elements if r.get("name") in ("Administrador de proyecto", "Miembro", "Member")),
            role_elements[0],
        )
        role_href = chosen_role["_links"]["self"]["href"]
        mem_resp = requests.post(
            f"{base_url}/api/v3/memberships",
            auth=auth,
            headers=headers,
            json={
                "_links": {
                    "project": {"href": f"/api/v3/projects/{created_project_id}"},
                    "principal": {"href": f"/api/v3/users/{user_id}"},
                    "roles": [{"href": role_href}],
                }
            },
            timeout=20,
        )
        assert mem_resp.status_code == 201, f"Fallo POST /api/v3/memberships: {mem_resp.status_code} {mem_resp.text}"

        # 3. Planificar Paquete de Trabajo asignado vía POST /api/v3/projects/:id/work_packages
        types_resp = requests.get(f"{base_url}/api/v3/projects/{created_project_id}/types", auth=auth, timeout=15)
        assert types_resp.status_code == 200
        first_type_href = types_resp.json()["_embedded"]["elements"][0]["_links"]["self"]["href"]

        wp_resp = requests.post(
            f"{base_url}/api/v3/projects/{created_project_id}/work_packages",
            auth=auth,
            headers=headers,
            json={
                "subject": "Tarea Planificada QA Equipo",
                "startDate": "2026-11-23",
                "dueDate": "2026-11-25",
                "estimatedTime": "PT8H",
                "_links": {
                    "type": {"href": first_type_href},
                    "assignee": {"href": f"/api/v3/users/{user_id}"},
                },
            },
            timeout=20,
        )
        assert wp_resp.status_code == 201, f"Fallo POST work_packages: {wp_resp.status_code} {wp_resp.text}"
        wp_data = wp_resp.json()
        wp_id = wp_data["id"]
        lock_ver = wp_data["lockVersion"]

        # 3. Reprogramar fechas (Drag & Drop del Planificador) vía PATCH /api/v3/work_packages/:id
        patch_resp = requests.patch(
            f"{base_url}/api/v3/work_packages/{wp_id}",
            auth=auth,
            headers=headers,
            json={
                "lockVersion": lock_ver,
                "startDate": "2026-11-24",
                "dueDate": "2026-11-26",
                "percentageDone": 40,
            },
            timeout=20,
        )
        assert patch_resp.status_code == 200, f"Fallo PATCH work_packages: {patch_resp.status_code} {patch_resp.text}"
        assert patch_resp.json()["startDate"] == "2026-11-24"

        # 4. Compartir Paquete con Usuario vía POST / GET / DELETE /api/v3/work_packages/:id/watchers
        watch_post = requests.post(
            f"{base_url}/api/v3/work_packages/{wp_id}/watchers",
            auth=auth,
            headers=headers,
            json={"user": {"href": f"/api/v3/users/{user_id}"}},
            timeout=15,
        )
        assert watch_post.status_code in (200, 201), f"Fallo POST watchers: {watch_post.status_code} {watch_post.text}"

        watch_get = requests.get(f"{base_url}/api/v3/work_packages/{wp_id}/watchers", auth=auth, timeout=15)
        assert watch_get.status_code == 200
        watchers_list = watch_get.json()["_embedded"]["elements"]
        assert any(str(w.get("id")) == str(user_id) for w in watchers_list), "El colaborador compartido no aparece en watchers."

        watch_del = requests.delete(
            f"{base_url}/api/v3/work_packages/{wp_id}/watchers/{user_id}",
            auth=auth,
            headers={"X-Requested-With": "XMLHttpRequest"},
            timeout=15,
        )
        assert watch_del.status_code == 204, f"Fallo DELETE watchers: {watch_del.status_code}"
    finally:
        proj_expr = str(created_project_id) if created_project_id else "nil"
        cleanup_rb = (
            f"Project.find_by(id: {proj_expr})&.destroy; "
            f"Token::API.find_by(id: {tok_id})&.destroy"
        )
        run_docker_cmd(["compose", "exec", "-T", "web", "bundle", "exec", "rails", "runner", cleanup_rb], timeout=90)


if __name__ == "__main__":
    raise SystemExit(pytest.main(["-v", __file__]))
