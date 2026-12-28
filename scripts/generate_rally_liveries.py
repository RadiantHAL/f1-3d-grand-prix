#!/usr/bin/env python3
"""Generate crisp 2048x2048 PNG livery atlases for all 38 Rally vehicles in blender/specs/rally.json.

Atlas layout (matching vehicle_gt3.py / vehicle_hyper.py / vehicle_rally.py UVMap):
  Top view     (UV V in [0.50, 1.00]): image y in [0, 1024),   rear=left,  nose=right
  Right flank  (UV V in [0.25, 0.50]): image y in [1024, 1536), rear=left,  nose=right
  Left flank   (UV V in [0.00, 0.25]): image y in [1536, 2048), nose=left,  rear=right
"""

from __future__ import annotations

import json
import math
import os
from typing import Tuple
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SPEC_PATH = os.path.join(ROOT, "blender", "specs", "rally.json")
OUT_DIR = os.path.join(ROOT, "blender", "liveries", "rally")
SIZE = 2048


def rgb255(col) -> Tuple[int, int, int]:
    # specs store linear-ish 0..1 sRGB tuples; keep vivid and balanced
    return tuple(max(0, min(255, int(round(c * 255)))) for c in col[:3])


def lighten(rgb, k=0.18):
    return tuple(min(255, int(c + (255 - c) * k)) for c in rgb)


def darken(rgb, k=0.22):
    return tuple(max(0, int(c * (1.0 - k))) for c in rgb)


def luma(rgb) -> float:
    return 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]


def load_font(size: int, bold: bool = True):
    candidates = [
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
        "/System/Library/Fonts/Helvetica.ttc",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    ]
    for p in candidates:
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except OSError:
                pass
    return ImageFont.load_default(size=size)


def draw_flank_band(
    draw: ImageDraw.ImageDraw,
    y0: int,
    h: int,
    pri,
    sec,
    acc,
    stp,
    pattern: str,
    number: str,
    team_label: str,
    spec_class: str,
    mirror_x: bool,
):
    """Draw a single side flank strip. If mirror_x=True, nose is at x=0 (left flank)."""
    W = SIZE
    map_x = (lambda px: W - px) if mirror_x else (lambda px: px)

    def poly(pts, fill):
        draw.polygon([(map_x(px), y0 + py) for px, py in pts], fill=fill)

    def rect(x_a, ya, x_b, yb, fill, outline=None, width=1):
        xa, xb = sorted((map_x(x_a), map_x(x_b)))
        draw.rectangle([xa, y0 + ya, xb, y0 + yb], fill=fill, outline=outline, width=width)

    # Base paint
    draw.rectangle([0, y0, W, y0 + h], fill=pri)

    # Lower carbon/matte gravel cladding sill band
    rect(0, int(h * 0.80), W, h, (22, 24, 28))
    # Thin accent pinstripe along lower skirt
    rect(0, int(h * 0.785), W, int(h * 0.805), acc)

    # Pattern geometry (designed with nose on right x=W, rear on left x=0)
    if pattern in ("diagonal_block", "gazoo"):
        poly([(0, 0), (880, 0), (620, h), (0, h)], sec)
        poly([(880, 0), (960, 0), (700, h), (620, h)], acc)
        poly([(1540, h), (1920, int(h * 0.14)), (2048, int(h * 0.14)), (2048, h)], sec)
        poly([(1470, h), (1540, h), (1920, int(h * 0.14)), (1850, int(h * 0.14))], acc)
    elif pattern in ("bull_wedge", "chevron_split"):
        poly([(0, 0), (1050, int(h * 0.34)), (780, h), (0, h)], sec)
        poly([(1050, int(h * 0.34)), (1140, int(h * 0.28)), (860, h), (780, h)], acc)
        poly([(1280, int(h * 0.56)), (2048, int(h * 0.16)), (2048, int(h * 0.30)), (1280, int(h * 0.72))], stp)
    elif pattern in ("classic_stripe", "martini"):
        rect(0, int(h * 0.42), W, int(h * 0.62), stp)
        rect(0, int(h * 0.46), W, int(h * 0.54), sec)
        rect(0, int(h * 0.54), W, int(h * 0.59), acc)
        poly([(120, int(h * 0.22)), (680, int(h * 0.22)), (560, int(h * 0.42)), (120, int(h * 0.42))], acc)
    elif pattern in ("tricolor", "hyundai"):
        poly([(0, int(h * 0.18)), (1180, int(h * 0.58)), (1180, int(h * 0.78)), (0, int(h * 0.48))], sec)
        poly([(0, int(h * 0.48)), (1180, int(h * 0.78)), (1180, h), (0, h)], acc)
        poly([(980, 0), (1560, 0), (1860, h), (1280, h)], stp)
        poly([(1560, 0), (1680, 0), (1980, h), (1860, h)], acc)
    elif pattern in ("swept_wing", "alitalia"):
        poly([(0, h), (760, int(h * 0.12)), (1140, int(h * 0.12)), (360, h)], sec)
        poly([(360, h), (1140, int(h * 0.12)), (1340, int(h * 0.12)), (560, h)], stp)
        poly([(560, h), (1340, int(h * 0.12)), (1500, int(h * 0.12)), (720, h)], acc)
    else:  # vertical_split / twin_band / arrow_fade / halo_panel / default
        poly([(0, 0), (740, 0), (540, h), (0, h)], sec)
        poly([(740, 0), (835, 0), (635, h), (540, h)], acc)
        poly([(835, 0), (885, 0), (685, h), (635, h)], stp)
        rect(1440, int(h * 0.42), 2048, int(h * 0.54), acc)

    # Door number plate (centered roughly between wheelbase axles)
    plate_x0, plate_x1 = 830, 1230
    plate_y0, plate_y1 = int(h * 0.28), int(h * 0.72)
    rect(plate_x0 - 8, plate_y0 - 8, plate_x1 + 8, plate_y1 + 8, (15, 17, 22))
    rect(plate_x0, plate_y0, plate_x1, plate_y1, (246, 247, 250))
    rect(plate_x0, plate_y0, plate_x1, plate_y0 + 36, acc)

    num_cx = (map_x(plate_x0) + map_x(plate_x1)) // 2
    draw.text((num_cx, y0 + plate_y0 + 18), spec_class.upper(), font=load_font(22), fill=(255, 255, 255), anchor="mm")
    draw.text((num_cx, y0 + (plate_y0 + 36 + plate_y1) // 2 + 2), str(number), font=load_font(126), fill=(14, 16, 20), anchor="mm")

    # Crisp team / works badge along rear quarter
    team_short = team_label.upper()[:16]
    badge_color = (248, 250, 252) if luma(sec) < 150 else (18, 20, 26)
    qx = (map_x(210) + map_x(620)) // 2
    draw.text((qx, y0 + int(h * 0.30)), team_short, font=load_font(30), fill=badge_color, anchor="mm")

    # Subtle panel shutlines (door seams & fender arcs)
    for sx in (540, 1180, 1520):
        xx = map_x(sx)
        draw.line([(xx, y0 + 20), (xx, y0 + int(h * 0.80))], fill=(18, 20, 24), width=3)


def generate_one(spec: dict) -> str:
    cid = spec["id"]
    pri = rgb255(spec["primary_color"])
    sec = rgb255(spec["secondary_color"])
    acc = rgb255(spec["accent_color"])
    stp = rgb255(spec["stripe_color"])
    pat = spec.get("livery_pattern", "diagonal_block")
    num = str(spec.get("number", "1"))
    team = spec.get("team_label", "WORKS RALLY")
    cls = spec.get("spec_class", "Rally1")

    img = Image.new("RGB", (SIZE, SIZE), pri)
    draw = ImageDraw.Draw(img)

    # ── TOP HALF (y = 0..1024): Hood (right), Roof (center), Rear deck (left) ──
    # Longitudinal center racing stripes across hood, roof, tail
    draw.rectangle([0, 412, SIZE, 612], fill=sec)
    draw.rectangle([0, 456, SIZE, 568], fill=pri)
    draw.rectangle([0, 492, SIZE, 532], fill=acc)

    # Side bonnet shoulder flashes
    draw.polygon([(1280, 0), (1920, 0), (1760, 250), (1180, 250)], fill=sec)
    draw.polygon([(1280, 1024), (1920, 1024), (1760, 774), (1180, 774)], fill=sec)
    draw.polygon([(1360, 250), (1760, 250), (1720, 290), (1320, 290)], fill=acc)
    draw.polygon([(1360, 774), (1760, 774), (1720, 734), (1320, 734)], fill=acc)

    # Roof rally plate (number + class)
    draw.rectangle([760, 320, 1180, 704], fill=(16, 18, 22))
    draw.rectangle([776, 336, 1164, 688], fill=(246, 248, 250))
    draw.rectangle([776, 336, 1164, 404], fill=acc)
    draw.text((970, 370), f"{cls.upper()}  •  WRC", font=load_font(30), fill=(255, 255, 255), anchor="mm")
    draw.text((970, 548), num, font=load_font(172), fill=(14, 16, 22), anchor="mm")

    # Hood vents graphics & tow chevron
    draw.rectangle([1470, 240, 1690, 355], fill=(26, 28, 32))
    draw.rectangle([1470, 669, 1690, 784], fill=(26, 28, 32))
    for i in range(4):
        draw.rectangle([1490 + i * 48, 255, 1522 + i * 48, 340], fill=(12, 13, 16))
        draw.rectangle([1490 + i * 48, 684, 1522 + i * 48, 769], fill=(12, 13, 16))

    # Crisp hood & tailgate panel seams
    for sx in (360, 740, 1280, 1880):
        draw.line([(sx, 0), (sx, 1024)], fill=(18, 20, 24), width=3)

    # ── Iconic real-life inspired accents for standout Rally icons ──
    if "subaru" in cid:
        # Gold stars & rally flash
        draw.rectangle([0, 440, SIZE, 584], fill=(245, 202, 24))
    elif "martini" in team.lower() or "lancia_delta" in cid or "lancia_037" in cid:
        for yy, col in ((360, (12, 48, 120)), (400, (46, 152, 220)), (442, (220, 24, 34)), (582, (220, 24, 34)), (624, (46, 152, 220)), (664, (12, 48, 120))):
            draw.rectangle([0, yy, SIZE, yy + 32], fill=col)
    elif "stratos" in cid:
        draw.polygon([(200, 0), (1450, 0), (1050, 512), (200, 512)], fill=(20, 132, 62))
        draw.polygon([(200, 1024), (1450, 1024), (1050, 512), (200, 512)], fill=(212, 26, 36))
    elif "audi_quattro" in cid:
        draw.polygon([(0, 0), (960, 0), (680, 1024), (0, 1024)], fill=(208, 28, 32))
        draw.polygon([(960, 0), (1120, 0), (840, 1024), (680, 1024)], fill=(120, 122, 126))
        draw.polygon([(1120, 0), (1260, 0), (980, 1024), (840, 1024)], fill=(24, 24, 28))

    # ── RIGHT FLANK (image y = 1024..1536, nose = right) ──
    draw_flank_band(draw, 1024, 512, pri, sec, acc, stp, pat, num, team, cls, mirror_x=False)
    # ── LEFT FLANK (image y = 1536..2048, nose = left) ──
    draw_flank_band(draw, 1536, 512, pri, sec, acc, stp, pat, num, team, cls, mirror_x=True)

    # Band dividers (thin dark safety gutter)
    draw.line([(0, 1024), (SIZE, 1024)], fill=(12, 14, 18), width=4)
    draw.line([(0, 1536), (SIZE, 1536)], fill=(12, 14, 18), width=4)

    out_path = os.path.join(OUT_DIR, f"{cid}.png")
    img.save(out_path, "PNG", optimize=True)
    return out_path


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    vehicles = json.load(open(SPEC_PATH, encoding="utf-8"))["vehicles"]
    for spec in vehicles:
        p = generate_one(spec)
    print(f"[RALLY LIVERIES] Generated {len(vehicles)} x {SIZE}x{SIZE} PNGs in {OUT_DIR}")


if __name__ == "__main__":
    main()
