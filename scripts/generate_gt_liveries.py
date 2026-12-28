#!/usr/bin/env python3
"""Generate crisp 2048x2048 PNG livery atlases for ALL 37 GT / GT3 / GT4 / GT2 / GTE / CUP vehicles.

Upgrades all 11 existing GT3 liveries (from 48-90 KB to crisp 2048x2048 racing atlases)
and generates the 26 missing GT liveries using the exact UVMap atlas layout shared by
blender/vehicle_gt3.py and blender/vehicle_hyper.py:
  Top view     (UV V in [0.50, 1.00]): image y in [0, 1024),   rear=left,  nose=right
  Right flank  (UV V in [0.25, 0.50]): image y in [1024, 1536), rear=left,  nose=right
  Left flank   (UV V in [0.00, 0.25]): image y in [1536, 2048), nose=left,  rear=right
"""

from __future__ import annotations

import json
import os
from typing import Tuple
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SPEC_PATH = os.path.join(ROOT, "blender", "specs", "gt.json")
OUT_DIR = os.path.join(ROOT, "blender", "liveries")
SIZE = 2048


def rgb255(col) -> Tuple[int, int, int]:
    return tuple(max(0, min(255, int(round(c * 255)))) for c in col[:3])


def luma(rgb) -> float:
    return 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]


def load_font(size: int):
    for p in (
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
        "/System/Library/Fonts/Helvetica.ttc",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    ):
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except OSError:
                pass
    return ImageFont.load_default(size=size)


def class_badge_color(spec_class: str):
    return {
        "GT3": (225, 6, 0),
        "GT4": (14, 132, 224),
        "GT2": (232, 138, 0),
        "GTE": (16, 158, 72),
        "CUP": (132, 34, 212),
    }.get(spec_class, (225, 6, 0))


def draw_flank(draw: ImageDraw.ImageDraw, y0: int, h: int, spec: dict, mirror_x: bool):
    W = SIZE
    pri = rgb255(spec["primary_color"])
    sec = rgb255(spec["secondary_color"])
    acc = rgb255(spec["accent_color"])
    stp = rgb255(spec["stripe_color"])
    pat = spec.get("livery_pattern", "classic_stripe")
    cls = spec.get("spec_class", "GT3")
    num = str(spec.get("number", "1"))
    team = spec.get("team_label", "GT MOTORSPORT").upper()[:18]
    badge_bg = class_badge_color(cls)

    mx = (lambda px: W - px) if mirror_x else (lambda px: px)

    def poly(pts, fill):
        draw.polygon([(mx(px), y0 + py) for px, py in pts], fill=fill)

    def rect(xa, ya, xb, yb, fill):
        x0, x1 = sorted((mx(xa), mx(xb)))
        draw.rectangle([x0, y0 + ya, x1, y0 + yb], fill=fill)

    # Base coat + carbon lower aero skirt + micro-weave shading stripe
    draw.rectangle([0, y0, W, y0 + h], fill=pri)
    rect(0, int(h * 0.80), W, h, (20, 22, 27))
    for i in range(0, W, 32):
        draw.line([(i, y0 + int(h * 0.80)), (i + 24, y0 + h)], fill=(30, 33, 40), width=4)
    rect(0, int(h * 0.78), W, int(h * 0.80), acc)

    # Pattern graphics
    if pat == "arrow_fade":
        poly([(0, 0), (960, 0), (680, h), (0, h)], (26, 28, 34))
        poly([(960, 0), (1055, 0), (775, h), (680, h)], acc)
        poly([(1055, 0), (1095, 0), (815, h), (775, h)], stp)
    elif pat == "bull_wedge":
        poly([(0, 0), (1120, int(h * 0.36)), (860, h), (0, h)], sec)
        poly([(1120, int(h * 0.36)), (1210, int(h * 0.30)), (950, h), (860, h)], acc)
        poly([(1540, 0), (1860, 0), (1680, int(h * 0.44)), (1440, int(h * 0.44))], acc)
    elif pat == "swept_wing":
        poly([(0, int(h * 0.16)), (1480, int(h * 0.62)), (1480, int(h * 0.74)), (0, int(h * 0.36))], acc)
        poly([(0, int(h * 0.36)), (1480, int(h * 0.74)), (1480, int(h * 0.78)), (0, int(h * 0.44))], stp)
        poly([(0, 0), (540, 0), (360, h), (0, h)], sec)
    elif pat == "diagonal_block":
        poly([(0, 0), (840, 0), (1120, h), (0, h)], sec)
        poly([(840, 0), (930, 0), (1210, h), (1120, h)], acc)
        poly([(1460, int(h * 0.56)), (2048, int(h * 0.18)), (2048, int(h * 0.30)), (1460, int(h * 0.68))], stp)
    elif pat in ("tricolor", "chevron_split"):
        poly([(0, 0), (680, 0), (920, int(h * 0.5)), (680, h), (0, h)], sec)
        poly([(680, 0), (775, 0), (1015, int(h * 0.5)), (775, h), (680, h)], stp)
        poly([(775, 0), (855, 0), (1095, int(h * 0.5)), (855, h), (775, h)], acc)
    else:  # classic_stripe / vertical_split / twin_band / halo_panel
        rect(0, int(h * 0.42), W, int(h * 0.50), sec)
        rect(0, int(h * 0.50), W, int(h * 0.56), acc)
        rect(0, int(h * 0.56), W, int(h * 0.59), stp)
        poly([(0, 0), (480, 0), (340, h), (0, h)], sec)

    # Number plate + class header (GT3 / GT4 / GT2 / GTE / CUP) positioned cleanly on lower door flank
    px0, px1 = 835, 1215
    py0, py1 = int(h * 0.40), int(h * 0.77)
    rect(px0 - 8, py0 - 8, px1 + 8, py1 + 8, (12, 14, 18))
    rect(px0, py0, px1, py1, (248, 249, 252))
    rect(px0, py0, px1, py0 + 36, badge_bg)
    cx = (mx(px0) + mx(px1)) // 2
    draw.text((cx, y0 + py0 + 18), f"{cls} PRO", font=load_font(22), fill=(255, 255, 255), anchor="mm")
    draw.text((cx, y0 + (py0 + 36 + py1) // 2 + 2), num, font=load_font(112), fill=(12, 14, 18), anchor="mm")

    # Rear quarter team badge & front fender motorsport flash
    qx = (mx(200) + mx(640)) // 2
    fg = (246, 248, 252) if luma(sec) < 155 else (16, 18, 24)
    draw.text((qx, y0 + int(h * 0.28)), team, font=load_font(28), fill=fg, anchor="mm")
    fx = (mx(1440) + mx(1820)) // 2
    mfg_fg = (246, 248, 252) if luma(pri) < 155 else (16, 18, 24)
    draw.text((fx, y0 + int(h * 0.62)), spec["display_name"].upper()[:14], font=load_font(24), fill=mfg_fg, anchor="mm")

    # Door & fender panel shutlines
    for sx in (520, 1260, 1560):
        xx = mx(sx)
        draw.line([(xx, y0 + 18), (xx, y0 + int(h * 0.78))], fill=(14, 16, 20), width=3)


def generate_one(spec: dict):
    cid = spec["id"]
    pri = rgb255(spec["primary_color"])
    sec = rgb255(spec["secondary_color"])
    acc = rgb255(spec["accent_color"])
    stp = rgb255(spec["stripe_color"])
    cls = spec.get("spec_class", "GT3")
    num = str(spec.get("number", "1"))
    badge_bg = class_badge_color(cls)

    img = Image.new("RGB", (SIZE, SIZE), pri)
    draw = ImageDraw.Draw(img)

    # ── TOP HALF (y = 0..1024): Tail (left) -> Roof (center) -> Hood/Nose (right) ──
    # Twin longitudinal endurance-style racing stripes
    draw.rectangle([0, 396, SIZE, 628], fill=sec)
    draw.rectangle([0, 444, SIZE, 580], fill=pri)
    draw.rectangle([0, 494, SIZE, 530], fill=acc)
    draw.rectangle([0, 384, SIZE, 396], fill=stp)
    draw.rectangle([0, 628, SIZE, 640], fill=stp)

    # Carbon splitter nose edge & rear diffuser trim
    draw.rectangle([1940, 0, SIZE, 1024], fill=(22, 24, 28))
    draw.rectangle([0, 0, 90, 1024], fill=(22, 24, 28))

    # Front fender louver shading accents
    for sy in (140, 770):
        draw.rectangle([1410, sy, 1690, sy + 114], fill=(22, 24, 28))
        for i in range(4):
            draw.rectangle([1430 + i * 62, sy + 14, 1468 + i * 62, sy + 100], fill=(10, 12, 16))

    # Hood & roof number plates (compact so hood vents stay crystal clear)
    for px0, py0, px1, py1, sz in ((860, 360, 1140, 664, 128), (1530, 418, 1730, 606, 86)):
        draw.rectangle([px0 - 6, py0 - 6, px1 + 6, py1 + 6], fill=(12, 14, 18))
        draw.rectangle([px0, py0, px1, py1], fill=(248, 249, 252))
        draw.rectangle([px0, py0, px1, py0 + 34], fill=badge_bg)
        draw.text(((px0 + px1) // 2, py0 + 17), cls, font=load_font(22), fill=(255, 255, 255), anchor="mm")
        draw.text(((px0 + px1) // 2, (py0 + 34 + py1) // 2 + 2), num, font=load_font(sz), fill=(12, 14, 18), anchor="mm")

    # Crisp panel shutlines
    for sx in (360, 740, 1340, 1860):
        draw.line([(sx, 0), (sx, 1024)], fill=(14, 16, 20), width=3)

    # Flanks
    draw_flank(draw, 1024, 512, spec, mirror_x=False)
    draw_flank(draw, 1536, 512, spec, mirror_x=True)

    draw.line([(0, 1024), (SIZE, 1024)], fill=(12, 14, 18), width=4)
    draw.line([(0, 1536), (SIZE, 1536)], fill=(12, 14, 18), width=4)

    out_path = os.path.join(OUT_DIR, f"{cid}.png")
    img.save(out_path, "PNG", optimize=True)
    return out_path


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    vehicles = json.load(open(SPEC_PATH, encoding="utf-8"))["vehicles"]
    for spec in vehicles:
        generate_one(spec)
    print(f"[GT LIVERIES] Generated {len(vehicles)} x {SIZE}x{SIZE} PNGs in {OUT_DIR}")


if __name__ == "__main__":
    main()
