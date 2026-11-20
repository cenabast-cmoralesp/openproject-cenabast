#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Generador Automatizado de Activos Gráficos Institucionales CENABAST para OpenProject.

Toma el logotipo institucional maestro (PNG RGBA 1600x1600 px) y genera de forma
reproducible todos los derivados optimizados de alta nitidez (con filtro LANCZOS
y preservación estricta del canal alfa RGBA) requeridos por la interfaz web,
barra de navegación superior (Retina @2x), vista móvil, pantalla de acceso y favicons.
"""

from __future__ import annotations

import argparse
import shutil
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont


PROJECT_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_EXTERNAL_LOGO = PROJECT_ROOT.parent / "logo_cenabast.png"
ASSETS_DIR = PROJECT_ROOT / "branding" / "assets"
BACKUP_MASTER_LOGO = ASSETS_DIR / "logo_cenabast_original.png"


BOLD_FONT_CANDIDATES = [
    r"C:\Windows\Fonts\segoeuib.ttf",
    r"C:\Windows\Fonts\arialbd.ttf",
    r"C:\Windows\Fonts\calibrib.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
    "/usr/share/fonts/TTF/DejaVuSans-Bold.ttf",
]

REGULAR_FONT_CANDIDATES = [
    r"C:\Windows\Fonts\seguisb.ttf",
    r"C:\Windows\Fonts\segoeui.ttf",
    r"C:\Windows\Fonts\arial.ttf",
    r"C:\Windows\Fonts\calibri.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
    "/usr/share/fonts/TTF/DejaVuSans.ttf",
]


def load_font(candidates: list[str], size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    """Carga la primera fuente TrueType disponible del sistema con fallback seguro."""
    for font_path in candidates:
        path = Path(font_path)
        if path.is_file():
            try:
                return ImageFont.truetype(str(path), size=size)
            except OSError:
                continue
    return ImageFont.load_default()


def resolve_source_logo(explicit_source: Path | None = None) -> Path:
    """Resuelve la ruta del logotipo maestro garantizando portabilidad multiplataforma."""
    if explicit_source and explicit_source.is_file():
        return explicit_source
    if DEFAULT_EXTERNAL_LOGO.is_file():
        return DEFAULT_EXTERNAL_LOGO
    if BACKUP_MASTER_LOGO.is_file():
        return BACKUP_MASTER_LOGO
    raise FileNotFoundError(
        f"No se encontró el logotipo maestro en '{DEFAULT_EXTERNAL_LOGO}' ni en '{BACKUP_MASTER_LOGO}'."
    )


def crop_seal_tight(master_img: Image.Image, pad_ratio: float = 0.015) -> Image.Image:
    """
    Recorta el sello circular institucional al límite exacto de su canal alfa,
    agregando un micro-margen proporcional cuadrado para evitar cortes de anti-aliasing.
    """
    rgba = master_img.convert("RGBA")
    bbox = rgba.getbbox()
    if not bbox:
        raise ValueError("El archivo de logotipo fuente está completamente transparente.")

    cropped = rgba.crop(bbox)
    w, h = cropped.size
    side = max(w, h)
    pad = max(2, int(round(side * pad_ratio)))
    canvas_side = side + (pad * 2)

    square = Image.new("RGBA", (canvas_side, canvas_side), (0, 0, 0, 0))
    offset_x = pad + (side - w) // 2
    offset_y = pad + (side - h) // 2
    square.paste(cropped, (offset_x, offset_y), cropped)
    return square


def resize_square(img: Image.Image, size: int) -> Image.Image:
    """Redimensiona una imagen cuadrada con filtro LANCZOS preservando RGBA."""
    return img.resize((size, size), resample=Image.Resampling.LANCZOS)


def build_header_lockup(seal_img: Image.Image, target_height: int = 88) -> Image.Image:
    """
    Construye el lockup horizontal institucional para `.op-logo` (altura 88px @2x -> 44px CSS).
    Renderiza al doble de resolución (2x supersampling) y reduce con LANCZOS para
    obtener máxima nitidez tipográfica sobre la cabecera azul (#1A73BA).
    """
    scale = 2
    work_h = target_height * scale  # 176 px en lienzo de trabajo

    seal_size = int(round(78 * scale))  # 156 px (equivale a 78px en lienzo final de 88px)
    seal_resized = resize_square(seal_img, seal_size)

    font_title = load_font(BOLD_FONT_CANDIDATES, size=44 * scale)
    font_subtitle = load_font(REGULAR_FONT_CANDIDATES, size=20 * scale)

    title_text = "CENABAST"
    subtitle_text = "Gestión de Proyectos"

    dummy = Image.new("RGBA", (10, 10), (0, 0, 0, 0))
    draw_dummy = ImageDraw.Draw(dummy)

    t_bbox = draw_dummy.textbbox((0, 0), title_text, font=font_title)
    s_bbox = draw_dummy.textbbox((0, 0), subtitle_text, font=font_subtitle)

    title_w = t_bbox[2] - t_bbox[0]
    title_h = t_bbox[3] - t_bbox[1]
    sub_w = s_bbox[2] - s_bbox[0]
    sub_h = s_bbox[3] - s_bbox[1]

    left_pad = 6 * scale
    gap_seal_divider = 14 * scale
    divider_w = 2 * scale
    gap_divider_text = 14 * scale
    right_pad = 10 * scale
    line_gap = 8 * scale

    text_block_w = max(title_w, sub_w)
    work_w = left_pad + seal_size + gap_seal_divider + divider_w + gap_divider_text + text_block_w + right_pad

    canvas = Image.new("RGBA", (work_w, work_h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas)

    # 1. Sello institucional centrado verticalmente con halo blanco sutil de contraste
    seal_x = left_pad
    seal_y = (work_h - seal_size) // 2
    ring_margin = 2 * scale
    draw.ellipse(
        [
            seal_x - ring_margin,
            seal_y - ring_margin,
            seal_x + seal_size + ring_margin - 1,
            seal_y + seal_size + ring_margin - 1,
        ],
        fill=(255, 255, 255, 235),
    )
    canvas.paste(seal_resized, (seal_x, seal_y), seal_resized)

    # 2. Línea divisoria vertical institucional sutil
    div_x = seal_x + seal_size + gap_seal_divider
    div_margin_y = 20 * scale
    draw.rectangle(
        [div_x, div_margin_y, div_x + divider_w - 1, work_h - div_margin_y],
        fill=(255, 255, 255, 115),
    )

    # 3. Bloque tipográfico blanco (#FFFFFF) perfectamente centrado en el eje vertical
    text_x = div_x + divider_w + gap_divider_text
    total_text_h = title_h + line_gap + sub_h
    start_y = (work_h - total_text_h) // 2

    draw.text(
        (text_x - t_bbox[0], start_y - t_bbox[1]),
        title_text,
        font=font_title,
        fill=(255, 255, 255, 255),
    )
    draw.text(
        (text_x - s_bbox[0], start_y + title_h + line_gap - s_bbox[1]),
        subtitle_text,
        font=font_subtitle,
        fill=(255, 255, 255, 240),
    )

    final_w = int(round(work_w / scale))
    return canvas.resize((final_w, target_height), resample=Image.Resampling.LANCZOS)


def build_apple_touch_icon(seal_img: Image.Image, size: int = 180) -> Image.Image:
    """
    Genera apple-touch-icon.png (180x180 px RGBA) con el sello centrado en alta definición.
    """
    return resize_square(seal_img, size)


def generate_all_assets(source_path: Path | None = None) -> dict[str, Path]:
    """Ejecuta el pipeline completo de generación y optimización de activos de marca."""
    ASSETS_DIR.mkdir(parents=True, exist_ok=True)
    resolved_src = resolve_source_logo(source_path)

    # 1. Respaldo autocontenido del archivo maestro original
    if resolved_src.resolve() != BACKUP_MASTER_LOGO.resolve():
        shutil.copy2(resolved_src, BACKUP_MASTER_LOGO)

    with Image.open(BACKUP_MASTER_LOGO) as master:
        seal_tight = crop_seal_tight(master)

        # 2. Sellos circulares (desktop Retina 128x128, móvil 88x88, login 240x240)
        seal_128_path = ASSETS_DIR / "logo-cenabast-seal.png"
        resize_square(seal_tight, 128).save(seal_128_path, format="PNG", optimize=True)

        mobile_88_path = ASSETS_DIR / "logo-cenabast-mobile.png"
        resize_square(seal_tight, 88).save(mobile_88_path, format="PNG", optimize=True)

        login_240_path = ASSETS_DIR / "logo-cenabast-login.png"
        resize_square(seal_tight, 240).save(login_240_path, format="PNG", optimize=True)

        # 3. Lockup horizontal para cabecera superior (altura exacta 88px @2x)
        header_path = ASSETS_DIR / "logo-cenabast-header.png"
        build_header_lockup(seal_tight, target_height=88).save(header_path, format="PNG", optimize=True)

        # 4. Apple Touch Icon (180x180) y Favicon multi-resolución (16x16, 32x32, 48x48)
        apple_path = ASSETS_DIR / "apple-touch-icon.png"
        build_apple_touch_icon(seal_tight, size=180).save(apple_path, format="PNG", optimize=True)

        favicon_path = ASSETS_DIR / "favicon.ico"
        ico_base = resize_square(seal_tight, 256)
        ico_base.save(
            favicon_path,
            format="ICO",
            sizes=[(16, 16), (32, 32), (48, 48)],
        )

    return {
        "original": BACKUP_MASTER_LOGO,
        "seal": seal_128_path,
        "mobile": mobile_88_path,
        "header": header_path,
        "login": login_240_path,
        "apple_touch_icon": apple_path,
        "favicon": favicon_path,
    }


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Genera los activos gráficos optimizados de CENABAST para OpenProject."
    )
    parser.add_argument(
        "--source",
        type=Path,
        default=None,
        help="Ruta opcional al archivo PNG maestro de CENABAST.",
    )
    args = parser.parse_args()

    try:
        outputs = generate_all_assets(args.source)
    except Exception as exc:
        print(f"[ERROR] Falló la generación de activos gráficos: {exc}", file=sys.stderr)
        return 1

    print("[OK] Activos gráficos institucionales CENABAST generados correctamente:")
    for key, path in outputs.items():
        with Image.open(path) as im:
            extra = f"ico_sizes={im.info.get('sizes')}" if path.suffix == ".ico" else ""
            print(f"  - {key:18s}: {path.name:28s} | {im.format} {im.mode} {im.size} {extra}".rstrip())
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
