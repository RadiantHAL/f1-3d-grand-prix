#!/usr/bin/env python3
"""Broadcast-grade 2048x2048 antialiased UV Livery Generator for 2026 NASCAR Cup Series.

Runs under system python3 with Pillow (PIL) + macOS TrueType fonts for razor-sharp
typography, smooth diagonal/swept graphics, carbon micro-weave, and photorealistic
2026 OEM front/rear fascia decals (Chevy ZL1, Ford Mustang Dark Horse, Toyota Camry XSE).

Atlas layout (2048x2048 PNG, UV origin bottom-left in Blender/glTF):
  U in [0.00, 0.84], V in [0.70, 1.00] (PIL y in [   0,  614]): LEFT side  (-Y, upright)
  U in [0.00, 0.84], V in [0.30, 0.70] (PIL y in [ 614, 1434]): TOP view   (deck -> roof -> hood)
  U in [0.00, 0.84], V in [0.00, 0.30] (PIL y in [1434, 2048]): RIGHT side (+Y, horiz-flipped upright)
  U in [0.85, 1.00], V in [0.50, 1.00] (PIL y in [   0, 1024]): FRONT OEM fascia decal
  U in [0.85, 1.00], V in [0.00, 0.50] (PIL y in [1024, 2048]): REAR OEM fascia decal

Usage:
  python3 blender/nascar_livery_gen.py
"""

from __future__ import annotations

import json
import math
import os
from pathlib import Path
from typing import Tuple

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

TEX = 2048
U_BODY = int(TEX * 0.84)        # 1720 px
U_FASCIA = int(TEX * 0.85)      # 1740 px
Y_LEFT_END = int(TEX * 0.30)    # 614 px  (V = 0.70..1.00)
Y_TOP_END = int(TEX * 0.70)     # 1434 px (V = 0.30..0.70)

SCRIPT_DIR = Path(__file__).resolve().parent
SPEC_PATH = SCRIPT_DIR / "specs" / "nascar.json"
OUT_DIR = SCRIPT_DIR / "liveries" / "nascar"

FONT_BLACK = "/System/Library/Fonts/Supplemental/Arial Black.ttf"
FONT_BOLD_IT = "/System/Library/Fonts/Supplemental/Arial Bold Italic.ttf"
FONT_BOLD = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"


def _font(path: str, size: int) -> ImageFont.FreeTypeFont:
    try:
        return ImageFont.truetype(path, size)
    except OSError:
        return ImageFont.load_default(size=size)


def _rgb(c) -> Tuple[int, int, int]:
    return tuple(max(0, min(255, int(round(x * 255)))) for x in c[:3])


def _luminance(rgb: Tuple[int, int, int]) -> float:
    return (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255.0


def _mix(a: Tuple[int, int, int], b: Tuple[int, int, int], t: float) -> Tuple[int, int, int]:
    return tuple(int(a[i] * (1.0 - t) + b[i] * t) for i in range(3))


def _render_text_layer(
    text: str,
    font_path: str,
    size: int,
    fill: Tuple[int, int, int],
    stroke: Tuple[int, int, int] = (10, 12, 16),
    stroke_w: int = 10,
    outer_stroke: Tuple[int, int, int] | None = None,
    shear: float = 0.16,
    rotate_deg: float = 0.0,
    flip_x: bool = False,
) -> Image.Image:
    """Render crisp antialiased motorsport lettering with optional slant & double outline."""
    fnt = _font(font_path, size)
    tmp = Image.new("RGBA", (size * max(len(text), 2) + 220, size * 2 + 120), (0, 0, 0, 0))
    d = ImageDraw.Draw(tmp)
    cx, cy = tmp.width // 2, tmp.height // 2
    if outer_stroke is not None:
        d.text((cx, cy), text, font=fnt, fill=outer_stroke, stroke_width=stroke_w + 10, stroke_fill=outer_stroke, anchor="mm")
    d.text((cx, cy), text, font=fnt, fill=fill, stroke_width=stroke_w, stroke_fill=stroke, anchor="mm")

    if abs(shear) > 0.001:
        w, h = tmp.size
        tmp = tmp.transform(
            (w + int(h * abs(shear)), h),
            Image.AFFINE,
            (1, shear, -shear * h * 0.5, 0, 1, 0),
            resample=Image.BICUBIC,
        )

    bbox = tmp.getbbox()
    if bbox:
        tmp = tmp.crop(bbox)
    if flip_x:
        tmp = tmp.transpose(Image.FLIP_LEFT_RIGHT)
    if abs(rotate_deg) > 0.1:
        tmp = tmp.rotate(rotate_deg, expand=True, resample=Image.BICUBIC)
    return tmp


def _paste_center(dst: Image.Image, src: Image.Image, cx: int, cy: int) -> None:
    dst.alpha_composite(src, (cx - src.width // 2, cy - src.height // 2))


def _make_carbon_weave(w: int, h: int, base: Tuple[int, int, int]) -> Image.Image:
    arr = np.empty((h, w, 3), dtype=np.uint8)
    yy, xx = np.mgrid[0:h, 0:w]
    pat = (((xx // 4 + yy // 4) % 2) * 8 - 4).astype(np.int16)
    for c in range(3):
        arr[..., c] = np.clip(int(base[c]) + pat, 6, 255).astype(np.uint8)
    return Image.fromarray(arr, mode="RGB")


def _paint_side(
    spec: dict,
    w: int,
    h: int,
    flip_x: bool,
) -> Image.Image:
    """Paint one full-resolution side profile band (top=belt/roof, bottom=rocker)."""
    pri = _rgb(spec["primary_color"])
    sec = _rgb(spec["secondary_color"])
    acc = _rgb(spec["accent_color"])
    stp = _rgb(spec["stripe_color"])
    pat = spec.get("livery_pattern", "chevron_split")
    num = str(spec["number"])
    sponsor = (spec.get("sponsor_label") or spec["team_label"].split()[0]).upper()
    oem = spec.get("oem", "chevy")

    side = Image.new("RGBA", (w, h), (*pri, 255))
    d = ImageDraw.Draw(side)

    # Metallic subtle vertical gradient sheen along door crown
    grad = np.zeros((h, w, 4), dtype=np.uint8)
    ys = np.linspace(0.0, 1.0, h)
    # bright highlight around upper door shoulder (y=0.35), deeper tone near rocker
    sheen = np.exp(-((ys - 0.34) / 0.16) ** 2) * 34.0
    shade = np.clip((ys - 0.62) / 0.38, 0.0, 1.0) * 55.0
    grad[..., 0] = 255
    grad[..., 1] = 255
    grad[..., 2] = 255
    grad[..., 3] = sheen[:, None].astype(np.uint8)
    side.alpha_composite(Image.fromarray(grad, mode="RGBA"))
    dark_grad = np.zeros((h, w, 4), dtype=np.uint8)
    dark_grad[..., 3] = shade[:, None].astype(np.uint8)
    side.alpha_composite(Image.fromarray(dark_grad, mode="RGBA"))

    # Pattern geometry (u=0 rear left -> u=w front right; y=0 top -> y=h bottom)
    if pat == "chevron_split":
        d.polygon([(int(w * 0.20), h), (int(w * 0.50), h), (int(w * 0.44), int(h * 0.26)), (int(w * 0.12), int(h * 0.34))], fill=sec)
        d.polygon([(int(w * 0.0), int(h * 0.66)), (w, int(h * 0.50)), (w, int(h * 0.57)), (0, int(h * 0.74))], fill=stp)
        d.polygon([(int(w * 0.0), int(h * 0.74)), (w, int(h * 0.57)), (w, int(h * 0.60)), (0, int(h * 0.78))], fill=acc)
    elif pat == "classic_stripe":
        d.polygon([(0, 0), (int(w * 0.43), 0), (int(w * 0.39), h), (0, h)], fill=sec)
        d.polygon([(int(w * 0.415), 0), (int(w * 0.44), 0), (int(w * 0.40), h), (int(w * 0.375), h)], fill=stp)
        d.rectangle([0, int(h * 0.68), w, int(h * 0.75)], fill=acc)
        d.rectangle([0, int(h * 0.75), w, int(h * 0.78)], fill=(15, 18, 24))
    elif pat == "diagonal_block":
        d.polygon([(0, 0), (int(w * 0.47), 0), (int(w * 0.34), h), (0, h)], fill=sec)
        d.polygon([(int(w * 0.455), 0), (int(w * 0.49), 0), (int(w * 0.36), h), (int(w * 0.325), h)], fill=stp)
        d.rectangle([0, int(h * 0.72), w, int(h * 0.77)], fill=acc)
    elif pat == "swept_wing":
        pts_top = [(int(w * t), int(h * (0.58 - 0.16 * math.sin(t * 4.5)))) for t in np.linspace(0, 1, 32)]
        d.polygon(pts_top + [(w, h), (0, h)], fill=sec)
        d.line(pts_top, fill=stp, width=22)
        d.line([(x, y - 20) for x, y in pts_top], fill=acc, width=10)
    elif pat == "twin_band":
        d.polygon([(0, 0), (int(w * 0.28), 0), (int(w * 0.22), h), (0, h)], fill=sec)
        d.rectangle([0, int(h * 0.62), w, int(h * 0.71)], fill=acc)
        d.rectangle([0, int(h * 0.72), w, int(h * 0.76)], fill=stp)
    elif pat == "vertical_split":
        d.polygon([(0, 0), (int(w * 0.45), 0), (int(w * 0.45), h), (0, h)], fill=sec)
        d.rectangle([int(w * 0.44), 0, int(w * 0.47), h], fill=acc)
        d.rectangle([0, int(h * 0.70), w, int(h * 0.76)], fill=stp)
    elif pat == "tricolor":
        d.rectangle([0, 0, int(w * 0.33), h], fill=sec)
        d.rectangle([int(w * 0.33), 0, int(w * 0.41), h], fill=acc)
        d.rectangle([int(w * 0.41), 0, int(w * 0.45), h], fill=stp)
    elif pat == "halo_panel":
        d.polygon([(int(w * 0.46), 0), (w, 0), (w, int(h * 0.36)), (int(w * 0.38), int(h * 0.62))], fill=(22, 25, 30))
        d.polygon([(int(w * 0.22), h), (int(w * 0.56), int(h * 0.54)), (int(w * 0.60), int(h * 0.58)), (int(w * 0.30), h)], fill=acc)
        d.polygon([(int(w * 0.58), int(h * 0.50)), (w, int(h * 0.26)), (w, int(h * 0.32)), (int(w * 0.62), int(h * 0.56))], fill=acc)
    else:
        d.rectangle([0, int(h * 0.64), w, int(h * 0.76)], fill=acc)

    # Carbon lower rocker panel & side-exit exhaust heat shield
    weave = _make_carbon_weave(w, int(h * 0.16), (20, 22, 28))
    side.paste(weave, (0, int(h * 0.84)))
    # Dual split side-exit exhaust trim accent
    d.rounded_rectangle([int(w * 0.46), int(h * 0.855), int(w * 0.54), int(h * 0.945)], radius=10, fill=(10, 11, 14), outline=(140, 145, 155), width=3)

    # Crisp dark beltline / panel seam pinstripes
    d.line([(0, int(h * 0.18)), (w, int(h * 0.18))], fill=(18, 20, 25), width=4)
    for px in (0.31, 0.47, 0.69):
        d.line([(int(w * px), int(h * 0.14)), (int(w * px), int(h * 0.84))], fill=(0, 0, 0, 60), width=3)

    # If right side (+Y), flip background so it mirrors front/rear cleanly BEFORE stamping text
    if flip_x:
        side = side.transpose(Image.FLIP_LEFT_RIGHT)

    # Text positions in visual reading space (if flip_x, front is on LEFT side of the image!)
    def px_u(u_from_rear: float) -> int:
        return int(w * (1.0 - u_from_rear if flip_x else u_from_rear))

    # Forward-shifted Next Gen door number (authentic ~0.58 from rear, behind front wheel arch)
    # Use high-contrast text color against the door paint behind it
    door_sample = side.getpixel((px_u(0.58), int(h * 0.48)))[:3]
    is_light_door = _luminance(door_sample) > 0.60
    num_fill = (16, 18, 24) if is_light_door else (248, 250, 252)
    num_stroke = (248, 250, 252) if is_light_door else (12, 14, 18)
    outer_ring = acc if _luminance(acc) > 0.25 else stp

    num_img = _render_text_layer(
        num,
        FONT_BLACK,
        size=215,
        fill=num_fill,
        stroke=num_stroke,
        stroke_w=11,
        outer_stroke=outer_ring,
        shear=0.18,
    )
    # Subtle drop shadow for depth
    shadow = num_img.copy()
    sd = shadow.getchannel("A")
    black_sh = Image.new("RGBA", shadow.size, (0, 0, 0, 145))
    black_sh.putalpha(sd.point(lambda a: int(a * 0.65)))
    black_sh = black_sh.filter(ImageFilter.GaussianBlur(6))
    _paste_center(side, black_sh, px_u(0.585) + 7, int(h * 0.47) + 8)
    _paste_center(side, num_img, px_u(0.585), int(h * 0.47))

    # Rear quarter / door sponsor banner (centered cleanly between rear wheel arch & door #)
    sp_sample = side.getpixel((px_u(0.40), int(h * 0.49)))[:3]
    sp_fill = (16, 18, 24) if _luminance(sp_sample) > 0.60 else (248, 250, 252)
    sp_stroke = (248, 250, 252) if _luminance(sp_sample) > 0.60 else (12, 14, 18)
    sp_img = _render_text_layer(
        sponsor[:10],
        FONT_BOLD_IT,
        size=56,
        fill=sp_fill,
        stroke=sp_stroke,
        stroke_w=4,
        shear=0.10,
    )
    _paste_center(side, sp_img, px_u(0.40), int(h * 0.48))

    # Front fender contingency badges (authentic NASCAR Cup + Goodyear + OEM mark)
    badge_x = px_u(0.84)
    cup_badge = _render_text_layer("CUP", FONT_BLACK, 24, (250, 204, 21), (10, 12, 16), 3, shear=0.12)
    oem_tag = "ZL1" if oem == "chevy" else "MUSTANG" if oem == "ford" else "CAMRY" if oem == "toyota" else "F-150"
    oem_badge = _render_text_layer(oem_tag, FONT_BOLD_IT, 24, (245, 247, 250), (10, 12, 16), 3, shear=0.10)
    _paste_center(side, cup_badge, badge_x, int(h * 0.25))
    _paste_center(side, oem_badge, badge_x, int(h * 0.31))

    # If right side, flip back so UV U=0..0.84 maps rear->front properly; viewer sees it upright & L->R!
    if flip_x:
        side = side.transpose(Image.FLIP_LEFT_RIGHT)
    return side


def _paint_top(spec: dict, w: int, h: int) -> Image.Image:
    """Paint hood, roof & decklid top atlas (x=0 rear -> x=w nose)."""
    pri = _rgb(spec["primary_color"])
    sec = _rgb(spec["secondary_color"])
    acc = _rgb(spec["accent_color"])
    stp = _rgb(spec["stripe_color"])
    pat = spec.get("livery_pattern", "chevron_split")
    num = str(spec["number"])
    sponsor = (spec.get("sponsor_label") or spec["team_label"].split()[0]).upper()

    top = Image.new("RGBA", (w, h), (*pri, 255))
    d = ImageDraw.Draw(top)
    cy = h // 2

    if pat in ("classic_stripe", "twin_band"):
        d.rectangle([0, cy - 125, w, cy - 58], fill=stp)
        d.rectangle([0, cy + 58, w, cy + 125], fill=stp)
        d.rectangle([0, cy - 138, w, cy - 125], fill=acc)
        d.rectangle([0, cy + 125, w, cy + 138], fill=acc)
    elif pat == "chevron_split":
        d.polygon([(int(w * 0.42), 0), (int(w * 0.56), 0), (int(w * 0.78), cy), (int(w * 0.56), h), (int(w * 0.42), h), (int(w * 0.64), cy)], fill=stp)
        d.polygon([(int(w * 0.56), 0), (int(w * 0.60), 0), (int(w * 0.82), cy), (int(w * 0.60), h), (int(w * 0.56), h), (int(w * 0.78), cy)], fill=acc)
        d.rectangle([0, 0, w, 72], fill=sec)
        d.rectangle([0, h - 72, w, h], fill=sec)
    elif pat == "diagonal_block":
        d.polygon([(0, 0), (int(w * 0.34), 0), (int(w * 0.44), cy), (int(w * 0.34), h), (0, h)], fill=sec)
        d.polygon([(int(w * 0.34), 0), (int(w * 0.38), 0), (int(w * 0.48), cy), (int(w * 0.38), h), (int(w * 0.34), h), (int(w * 0.44), cy)], fill=stp)
    elif pat == "swept_wing":
        d.rectangle([0, cy - 140, w, cy + 140], fill=sec)
        d.line([(0, cy - 140), (w, cy - 140)], fill=stp, width=18)
        d.line([(0, cy + 140), (w, cy + 140)], fill=stp, width=18)
    else:
        d.rectangle([0, cy - 86, w, cy + 86], fill=acc)
        d.rectangle([0, 0, w, 84], fill=sec)
        d.rectangle([0, h - 84, w, h], fill=sec)

    # Dark recessed hood radiator louver strips flanking the hood sponsor cleanly
    for i in range(5):
        lx = int(w * (0.71 + i * 0.018))
        d.rounded_rectangle([lx, cy - 220, lx + 12, cy - 138], radius=4, fill=(14, 16, 22))
        d.rounded_rectangle([lx, cy + 138, lx + 12, cy + 220], radius=4, fill=(14, 16, 22))

    # Recessed twin roof flap seam outlines
    for sy in (-130, 130):
        d.rectangle([int(w * 0.36), cy + sy - 54, int(w * 0.43), cy + sy + 54], outline=(14, 16, 22), width=5)

    # Subtle hood / decklid panel shutlines
    for fx in (0.16, 0.33, 0.62, 0.90):
        d.line([(int(w * fx), 0), (int(w * fx), h)], fill=(0, 0, 0, 70), width=4)

    # Roof number (upright horizontally from side/3/4 TV view; slightly tighter for clean roof margins)
    roof_col = (18, 20, 26) if _luminance(pri) > 0.62 else (248, 250, 252)
    roof_str = (248, 250, 252) if _luminance(pri) > 0.62 else (12, 14, 18)
    roof_num = _render_text_layer(num, FONT_BLACK, 205, roof_col, roof_str, 11, acc if _luminance(acc) > 0.25 else stp, shear=0.14, rotate_deg=90)
    _paste_center(top, roof_num, int(w * 0.45), cy)

    # Hood sponsor wordmark (cleanly forward of windshield, upright facing front)
    hood_sp = _render_text_layer(sponsor[:10], FONT_BOLD_IT, 88, roof_col, roof_str, 6, shear=0.08, rotate_deg=90)
    _paste_center(top, hood_sp, int(w * 0.78), cy)
    return top


def _paint_front_fascia(spec: dict, w: int, h: int) -> Image.Image:
    """Photorealistic antialiased 2026 OEM front grille & headlight decal atlas."""
    pri = _rgb(spec["primary_color"])
    oem = spec.get("oem", "chevy")
    img = Image.new("RGBA", (w, h), (*pri, 255))
    d = ImageDraw.Draw(img)

    dark = (14, 16, 22)
    mesh = (28, 32, 40)

    def draw_honeycomb(bbox):
        x0, y0, x1, y1 = bbox
        d.rounded_rectangle(bbox, radius=14, fill=dark, outline=(42, 46, 56), width=5)
        for yy in range(y0 + 10, y1 - 6, 18):
            off = 9 if ((yy // 18) % 2) else 0
            for xx in range(x0 + 8 + off, x1 - 8, 20):
                d.ellipse([xx - 5, yy - 5, xx + 5, yy + 5], fill=mesh)

    if oem == "chevy":
        # 2026 Chevy ZL1 Carbon Performance Package
        draw_honeycomb((int(w * 0.08), int(h * 0.50), int(w * 0.92), int(h * 0.92)))
        draw_honeycomb((int(w * 0.28), int(h * 0.24), int(w * 0.72), int(h * 0.40)))
        # Carbon center splitter lip bar
        d.rectangle([0, int(h * 0.92), w, h], fill=(18, 20, 26))
        # Swept sharp ZL1 headlight blades with white LED DRLs
        for s in (-1, 1):
            pts = (
                [(int(w * 0.04), int(h * 0.19)), (int(w * 0.34), int(h * 0.26)), (int(w * 0.32), int(h * 0.38)), (int(w * 0.06), int(h * 0.34))]
                if s < 0
                else [(int(w * 0.96), int(h * 0.19)), (int(w * 0.66), int(h * 0.26)), (int(w * 0.68), int(h * 0.38)), (int(w * 0.94), int(h * 0.34))]
            )
            d.polygon(pts, fill=(22, 26, 34), outline=(90, 98, 112), width=3)
            # DRL ribbon
            d.line([pts[3], pts[2]], fill=(240, 248, 255), width=11)
            d.line([(pts[0][0], pts[0][1] + 24), (pts[1][0], pts[1][1] + 20)], fill=(190, 225, 255), width=6)
        # Gold Chevrolet bowtie emblem
        cx, cy = w // 2, int(h * 0.32)
        d.polygon([(cx - 26, cy - 8), (cx - 10, cy - 8), (cx - 8, cy - 15), (cx + 8, cy - 15), (cx + 10, cy - 8), (cx + 26, cy - 8), (cx + 22, cy + 8), (cx + 10, cy + 8), (cx + 8, cy + 15), (cx - 8, cy + 15), (cx - 10, cy + 8), (cx - 22, cy + 8)], fill=(235, 192, 48), outline=(24, 24, 28), width=3)
        lbl = _render_text_layer("ZL1", FONT_BLACK, 34, (245, 247, 250), (10, 12, 16), 3, shear=0.14)
        _paste_center(img, lbl, w // 2, int(h * 0.11))

    elif oem == "ford":
        # 2026 Ford Mustang Dark Horse
        draw_honeycomb((int(w * 0.22), int(h * 0.26), int(w * 0.78), int(h * 0.62)))
        draw_honeycomb((int(w * 0.16), int(h * 0.70), int(w * 0.84), int(h * 0.90)))
        # Twin nostril vents flanking upper grille
        for nx0, nx1 in ((0.18, 0.26), (0.74, 0.82)):
            d.rounded_rectangle([int(w * nx0), int(h * 0.30), int(w * nx1), int(h * 0.56)], radius=6, fill=(10, 12, 16), outline=(58, 62, 72), width=3)
        # Tri-bar Mustang LED headlights
        for x0, x1 in ((0.03, 0.26), (0.74, 0.97)):
            d.rounded_rectangle([int(w * x0), int(h * 0.22), int(w * x1), int(h * 0.38)], radius=10, fill=(16, 18, 24), outline=(92, 98, 112), width=3)
            for k in (0.24, 0.50, 0.76):
                bx = int(w * (x0 + (x1 - x0) * k))
                d.line([(bx, int(h * 0.25)), (bx, int(h * 0.35))], fill=(242, 248, 255), width=8)
        d.ellipse([w // 2 - 22, int(h * 0.41) - 18, w // 2 + 22, int(h * 0.41) + 18], fill=(210, 218, 228), outline=(22, 24, 28), width=3)
        lbl = _render_text_layer("DARK HORSE", FONT_BLACK, 26, (245, 247, 250), (10, 12, 16), 3, shear=0.10)
        _paste_center(img, lbl, w // 2, int(h * 0.11))

    elif oem == "toyota":
        # 2026 Toyota Camry XSE Hammerhead Nose
        draw_honeycomb((int(w * 0.06), int(h * 0.52), int(w * 0.94), int(h * 0.92)))
        # Upper black hammerhead slot bar
        d.rounded_rectangle([int(w * 0.06), int(h * 0.27), int(w * 0.94), int(h * 0.34)], radius=6, fill=dark)
        # C-shaped DRL headlights
        for side in (-1, 1):
            x_out = int(w * (0.04 if side < 0 else 0.96))
            x_in = int(w * (0.31 if side < 0 else 0.69))
            xl, xr = min(x_out, x_in), max(x_out, x_in)
            d.rounded_rectangle([xl, int(h * 0.18), xr, int(h * 0.38)], radius=12, fill=(18, 22, 28), outline=(92, 100, 114), width=3)
            # C-shape LED
            d.line([(x_in, int(h * 0.21)), (x_out, int(h * 0.21)), (x_out, int(h * 0.35)), (x_in, int(h * 0.35))], fill=(242, 249, 255), width=8)
        d.ellipse([w // 2 - 26, int(h * 0.26) - 18, w // 2 + 26, int(h * 0.26) + 18], fill=(228, 232, 238), outline=(22, 26, 32), width=4)
        lbl = _render_text_layer("CAMRY XSE", FONT_BLACK, 26, (245, 247, 250), (10, 12, 16), 3, shear=0.10)
        _paste_center(img, lbl, w // 2, int(h * 0.10))
    else:
        # Ford F-150 Craftsman Truck
        draw_honeycomb((int(w * 0.12), int(h * 0.24), int(w * 0.88), int(h * 0.72)))
        d.rectangle([int(w * 0.12), int(h * 0.44), int(w * 0.88), int(h * 0.54)], fill=(48, 54, 66))
        for x0, x1 in ((0.03, 0.14), (0.86, 0.97)):
            d.rounded_rectangle([int(w * x0), int(h * 0.22), int(w * x1), int(h * 0.70)], radius=10, fill=(24, 26, 32), outline=(245, 176, 38), width=8)
        lbl = _render_text_layer("F-150", FONT_BLACK, 32, (245, 247, 250), (10, 12, 16), 3)
        _paste_center(img, lbl, w // 2, int(h * 0.11))

    return img


def _paint_rear_fascia(spec: dict, w: int, h: int) -> Image.Image:
    """Photorealistic antialiased 2026 OEM rear taillight & deck panel decal atlas."""
    pri = _rgb(spec["primary_color"])
    oem = spec.get("oem", "chevy")
    num = str(spec["number"])
    img = Image.new("RGBA", (w, h), (*pri, 255))
    d = ImageDraw.Draw(img)

    # Full-width gloss black rear valance & lower carbon diffuser surround
    d.rectangle([0, int(h * 0.24), w, int(h * 0.46)], fill=(18, 20, 26))
    d.rectangle([0, int(h * 0.76), w, h], fill=(16, 18, 22))

    red_led = (242, 26, 26)
    red_glow = (255, 92, 92)
    if oem == "chevy":
        for x0, x1 in ((0.04, 0.18), (0.20, 0.34), (0.66, 0.80), (0.82, 0.96)):
            d.rounded_rectangle([int(w * x0), int(h * 0.28), int(w * x1), int(h * 0.42)], radius=10, fill=red_led, outline=red_glow, width=4)
        name = "ZL1"
    elif oem == "ford":
        for x0 in (0.06, 0.14, 0.22, 0.72, 0.80, 0.88):
            d.rounded_rectangle([int(w * x0), int(h * 0.27), int(w * (x0 + 0.055)), int(h * 0.43)], radius=6, fill=red_led, outline=red_glow, width=3)
        name = "DARK HORSE"
    elif oem == "toyota":
        for x0, x1 in ((0.04, 0.34), (0.66, 0.96)):
            d.rounded_rectangle([int(w * x0), int(h * 0.30), int(w * x1), int(h * 0.40)], radius=10, fill=red_led, outline=red_glow, width=4)
        name = "CAMRY XSE"
    else:
        for x0, x1 in ((0.04, 0.16), (0.84, 0.96)):
            d.rounded_rectangle([int(w * x0), int(h * 0.24), int(w * x1), int(h * 0.56)], radius=10, fill=red_led, outline=red_glow, width=4)
        name = "F-150"

    tag = _render_text_layer(name, FONT_BLACK, 24, (240, 244, 248), (10, 12, 16), 3, shear=0.08)
    _paste_center(img, tag, w // 2, int(h * 0.35))
    num_tag = _render_text_layer(num, FONT_BLACK, 64, (248, 250, 252), (12, 14, 18), 5, shear=0.14)
    _paste_center(img, num_tag, w // 2, int(h * 0.60))
    return img


def generate_all() -> None:
    os.makedirs(OUT_DIR, exist_ok=True)
    specs = json.loads(SPEC_PATH.read_text(encoding="utf-8"))["vehicles"]
    for spec in specs:
        canvas = Image.new("RGBA", (TEX, TEX), (*_rgb(spec["primary_color"]), 255))
        # Left side (-Y): PIL y = 0..Y_LEFT_END (Blender V = 0.70..1.00)
        canvas.paste(_paint_side(spec, U_BODY, Y_LEFT_END, flip_x=False), (0, 0))
        # Top view: PIL y = Y_LEFT_END..Y_TOP_END (Blender V = 0.30..0.70)
        canvas.paste(_paint_top(spec, U_BODY, Y_TOP_END - Y_LEFT_END), (0, Y_LEFT_END))
        # Right side (+Y): PIL y = Y_TOP_END..TEX (Blender V = 0.00..0.30)
        canvas.paste(_paint_side(spec, U_BODY, TEX - Y_TOP_END, flip_x=True), (0, Y_TOP_END))
        # Front OEM fascia decal: PIL x = U_FASCIA..TEX, y = 0..1024 (Blender V = 0.50..1.00)
        canvas.paste(_paint_front_fascia(spec, TEX - U_FASCIA, TEX // 2), (U_FASCIA, 0))
        # Rear OEM fascia decal: PIL x = U_FASCIA..TEX, y = 1024..2048 (Blender V = 0.00..0.50)
        canvas.paste(_paint_rear_fascia(spec, TEX - U_FASCIA, TEX // 2), (U_FASCIA, TEX // 2))

        out_path = OUT_DIR / f"{spec['id']}.png"
        canvas.convert("RGB").save(out_path, "PNG", optimize=True)
        # Also save true 4:1 landscape 1024x256 OEM front & rear fascia decals (zero aspect squish!)
        front_hd = _paint_front_fascia(spec, 1024, 256).convert("RGB")
        front_hd.save(OUT_DIR / f"{spec['id']}_front.png", "PNG", optimize=True)
        rear_hd = _paint_rear_fascia(spec, 1024, 256).convert("RGB")
        rear_hd.save(OUT_DIR / f"{spec['id']}_rear.png", "PNG", optimize=True)
        print(f"[NASCAR LIVERY HD] Saved {out_path.name} + _front.png + _rear.png")
    print(f"[NASCAR LIVERY HD] Done — {len(specs)} 2048x2048 antialiased PNGs.")


if __name__ == "__main__":
    generate_all()
