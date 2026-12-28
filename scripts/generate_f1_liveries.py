"""Generate crisp 2048x2048 anti-aliased PNG liveries for all 2025 & 2026 F1 teams.

UV convention matches blender/vehicle_base.py generate_body_uv():
  U = 0.0 (rear) -> 1.0 (nose)
  V = 0.0 (right) -> 0.5 (centerline) -> 1.0 (left)
  (PIL row 0 is V=1.0 top in Blender image coords? Wait: Blender loads PNG bottom-up,
   so row 0 = V=1.0, row H-1 = V=0.0. Because all livery stripes are symmetric around V=0.5,
   flipping vertically preserves exact symmetry; side text is drawn upright on BOTH flanks!)
"""

from __future__ import annotations

import json
import math
import os
from pathlib import Path
from typing import Dict, List, Tuple

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
SPEC_PATH = ROOT / "blender" / "specs" / "f1.json"
OUT_DIR = ROOT / "blender" / "liveries" / "f1"

FONT_BOLD = "/System/Library/Fonts/Supplemental/Arial Black.ttf"
FONT_REG = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"
if not os.path.exists(FONT_BOLD):
    FONT_BOLD = "/Library/Fonts/Arial Unicode.ttf"
if not os.path.exists(FONT_REG):
    FONT_REG = FONT_BOLD

SIZE = 2048


def _font(size: int, heavy: bool = True) -> ImageFont.FreeTypeFont:
    try:
        return ImageFont.truetype(FONT_BOLD if heavy else FONT_REG, size)
    except OSError:
        return ImageFont.load_default()


def _rgb(c: List[float]) -> Tuple[int, int, int]:
    return (int(max(0, min(1, c[0])) * 255), int(max(0, min(1, c[1])) * 255), int(max(0, min(1, c[2])) * 255))


# Unique per-team sponsor wordmarks & secondary driver metadata
TEAM_SPONSORS: Dict[str, Dict[str, object]] = {
    "mclaren": {
        "brand": "McLAREN",
        "sidepod": "OKX",
        "nose": "ARROW",
        "cover": "Chrome",
        "wing": "MasterCard",
        "pri": (252, 108, 12),
        "sec": (18, 20, 26),
        "acc": (0, 178, 232),
        "stp": (255, 165, 36),
        "text_fg": (255, 255, 255),
        "num_bg": (18, 20, 26),
        "num_fg": (255, 255, 255),
    },
    "ferrari": {
        "brand": "FERRARI",
        "sidepod": "SHELL",
        "nose": "UNICREDIT",
        "cover": "hp",
        "wing": "CEVA",
        "pri": (208, 10, 20),
        "sec": (20, 22, 26),
        "acc": (245, 247, 250),
        "stp": (255, 215, 0),
        "text_fg": (255, 255, 255),
        "num_bg": (245, 247, 250),
        "num_fg": (18, 20, 24),
    },
    "redbull": {
        "brand": "RED BULL",
        "sidepod": "ORACLE",
        "nose": "MOBIL 1",
        "cover": "BYBIT",
        "wing": "TAG HEUER",
        "pri": (14, 24, 62),
        "sec": (10, 14, 26),
        "acc": (218, 30, 32),
        "stp": (252, 208, 22),
        "text_fg": (252, 208, 22),
        "num_bg": (218, 30, 32),
        "num_fg": (252, 208, 22),
    },
    "mercedes": {
        "brand": "MERCEDES",
        "sidepod": "PETRONAS",
        "nose": "SAP",
        "cover": "INEOS",
        "wing": "TeamViewer",
        "pri": (196, 206, 216),
        "sec": (14, 18, 24),
        "acc": (0, 210, 190),
        "stp": (235, 242, 248),
        "text_fg": (0, 210, 190),
        "num_bg": (14, 18, 24),
        "num_fg": (0, 210, 190),
    },
    "aston_martin": {
        "brand": "ASTON MARTIN",
        "sidepod": "aramco",
        "nose": "VALVOLINE",
        "cover": "Cognizant",
        "wing": "NEXUS",
        "pri": (0, 104, 90),
        "sec": (12, 24, 22),
        "acc": (206, 224, 0),
        "stp": (0, 168, 142),
        "text_fg": (245, 250, 248),
        "num_bg": (0, 74, 64),
        "num_fg": (206, 224, 0),
    },
    "alpine": {
        "brand": "ALPINE",
        "sidepod": "BWT",
        "nose": "CASTROL",
        "cover": "E-TECH",
        "wing": "ENI",
        "pri": (0, 132, 238),
        "sec": (18, 22, 30),
        "acc": (255, 92, 162),
        "stp": (245, 248, 252),
        "text_fg": (255, 255, 255),
        "num_bg": (18, 22, 30),
        "num_fg": (255, 92, 162),
    },
    "williams": {
        "brand": "WILLIAMS",
        "sidepod": "ATLASSIAN",
        "nose": "KOMATSU",
        "cover": "DURACELL",
        "wing": "GULF",
        "pri": (0, 82, 228),
        "sec": (6, 28, 66),
        "acc": (212, 128, 48),  # Copper Duracell airbox accent
        "stp": (245, 248, 252),
        "text_fg": (255, 255, 255),
        "num_bg": (6, 28, 66),
        "num_fg": (255, 255, 255),
    },
    "racing_bulls": {
        "brand": "VCARB",
        "sidepod": "VISA",
        "nose": "CASH APP",
        "cover": "TUDOR",
        "wing": "ORLEN",
        "pri": (236, 240, 246),
        "sec": (14, 38, 108),
        "acc": (225, 28, 68),
        "stp": (36, 115, 240),
        "text_fg": (14, 38, 108),
        "num_bg": (14, 38, 108),
        "num_fg": (255, 255, 255),
    },
    "haas": {
        "brand": "HAAS",
        "sidepod": "MoneyGram",
        "nose": "TOYOTA GR",
        "cover": "VF-SPEC",
        "wing": "PALM",
        "pri": (238, 240, 244),
        "sec": (16, 18, 24),
        "acc": (230, 12, 42),
        "stp": (36, 40, 48),
        "text_fg": (16, 18, 24),
        "num_bg": (230, 12, 42),
        "num_fg": (255, 255, 255),
    },
    "sauber": {
        "brand": "SAUBER",
        "sidepod": "Stake",
        "nose": "KICK",
        "cover": "KICK.COM",
        "wing": "C45",
        "pri": (0, 224, 32),
        "sec": (14, 16, 20),
        "acc": (68, 255, 110),
        "stp": (20, 24, 30),
        "text_fg": (14, 16, 20),
        "num_bg": (14, 16, 20),
        "num_fg": (0, 224, 32),
    },
    "audi": {
        "brand": "AUDI",
        "sidepod": "Revolut",
        "nose": "AUDI SPORT",
        "cover": "CASTROL",
        "wing": "R26",
        "pri": (186, 190, 198),
        "sec": (14, 16, 22),
        "acc": (244, 36, 20),
        "stp": (245, 247, 250),
        "text_fg": (245, 247, 250),
        "num_bg": (14, 16, 22),
        "num_fg": (244, 36, 20),
    },
    "cadillac": {
        "brand": "CADILLAC",
        "sidepod": "TWG",
        "nose": "GM",
        "cover": "CADILLAC",
        "wing": "V-SERIES",
        "pri": (20, 22, 28),
        "sec": (176, 184, 196),
        "acc": (214, 164, 34),
        "stp": (30, 108, 224),
        "text_fg": (245, 247, 250),
        "num_bg": (214, 164, 34),
        "num_fg": (16, 18, 22),
    },
}


def _team_key(car_id: str) -> str:
    for k in TEAM_SPONSORS:
        if car_id.startswith(k):
            return k
    return "mclaren"


def _add_carbon_weave(arr: np.ndarray, mask: np.ndarray) -> None:
    ys, xs = np.where(mask)
    if len(ys) == 0:
        return
    # Subtle satin diagonal twill carbon-fiber micro-pattern
    pattern = (((xs // 4) + (ys // 4)) % 2).astype(np.float32) * 10.0 - 5.0
    fine = (((xs // 2) - (ys // 2)) % 2).astype(np.float32) * 4.0 - 2.0
    delta = (pattern + fine)[:, None]
    arr[ys, xs, :3] = np.clip(arr[ys, xs, :3].astype(np.float32) + delta, 0, 255).astype(np.uint8)


def _draw_rotated_text(
    base: Image.Image,
    text: str,
    xy: Tuple[int, int],
    font_size: int,
    fill: Tuple[int, int, int],
    angle: float = 0.0,
    stroke: Tuple[int, int, int] | None = None,
    stroke_w: int = 0,
    heavy: bool = True,
) -> None:
    fnt = _font(font_size, heavy=heavy)
    dummy = ImageDraw.Draw(base)
    bbox = dummy.textbbox((0, 0), text, font=fnt, stroke_width=stroke_w)
    tw, th = bbox[2] - bbox[0] + 24, bbox[3] - bbox[1] + 24
    layer = Image.new("RGBA", (tw, th), (0, 0, 0, 0))
    ld = ImageDraw.Draw(layer)
    ld.text(
        (tw // 2, th // 2),
        text,
        font=fnt,
        fill=(*fill, 255),
        anchor="mm",
        stroke_width=stroke_w,
        stroke_fill=(*stroke, 255) if stroke else None,
    )
    rot = layer.rotate(angle, expand=True, resample=Image.Resampling.BICUBIC)
    base.paste(rot, (xy[0] - rot.width // 2, xy[1] - rot.height // 2), rot)


def generate_one(v: dict) -> Path:
    car_id = v["id"]
    year = int(v.get("year", 2025))
    num = str(v.get("number", "1"))
    tkey = _team_key(car_id)
    cfg = TEAM_SPONSORS[tkey]

    pri = cfg["pri"]
    sec = cfg["sec"]
    acc = cfg["acc"]
    stp = cfg["stp"]
    text_fg = cfg["text_fg"]
    num_bg = cfg["num_bg"]
    num_fg = cfg["num_fg"]

    # Render livery on 2048x2048 RGBA canvas
    img = Image.new("RGBA", (SIZE, SIZE), (*pri, 255))
    d = ImageDraw.Draw(img)

    # Coordinate helpers: u in [0 rear .. 1 nose], v in [0 right .. 1 left]
    def P(u: float, vv: float) -> Tuple[int, int]:
        return (int(u * SIZE), int((1.0 - vv) * SIZE))

    def mirror_poly(color: Tuple[int, int, int], pts: List[Tuple[float, float]]) -> None:
        d.polygon([P(u, vv) for u, vv in pts], fill=(*color, 255))
        d.polygon([P(u, 1.0 - vv) for u, vv in pts], fill=(*color, 255))

    # Track carbon regions for authentic exposed twill carbon-fiber texture
    carbon_mask = np.zeros((SIZE, SIZE), dtype=bool)
    # Shared rear gearbox packaging & lower outer skirt carbon
    for box in (
        (0.0, 0.0, 0.14, 1.0),
        (0.0, 0.0, 1.0, 0.14),
        (0.0, 0.86, 1.0, 1.0),
    ):
        u0, v0, u1, v1 = box
        d.rectangle([P(u0, v1), P(u1, v0)], fill=(*sec, 255))
        carbon_mask[int((1 - v1) * SIZE) : int((1 - v0) * SIZE), int(u0 * SIZE) : int(u1 * SIZE)] = True

    if tkey == "mclaren":
        # Papaya & exposed carbon angular blocks + electric blue accent
        mirror_poly(sec, [(0.0, 0.14), (0.44, 0.14), (0.68, 0.36), (0.48, 0.42), (0.14, 0.40)])
        mirror_poly(acc, [(0.43, 0.14), (0.47, 0.14), (0.70, 0.36), (0.66, 0.36)])
        d.rectangle([P(0.18, 0.52), P(0.76, 0.48)], fill=(*stp, 255))
        d.rectangle([P(0.89, 0.58), P(1.0, 0.42)], fill=(*pri, 255))
        mirror_poly(sec, [(0.74, 0.24), (0.86, 0.24), (0.86, 0.30), (0.74, 0.30)])
        if year >= 2026:
            # 2026 MCL40 sharper dark carbon aero shoulder flash
            mirror_poly(sec, [(0.24, 0.36), (0.56, 0.36), (0.62, 0.46), (0.28, 0.46)])
    elif tkey == "ferrari":
        # Rosso Corsa + crisp HP white engine-cover band + Modena yellow pinstripe
        d.rectangle([P(0.18, 0.68), P(0.35, 0.32)], fill=(*acc, 255))
        d.rectangle([P(0.35, 0.70), P(0.365, 0.30)], fill=(*stp, 255))
        mirror_poly(stp, [(0.36, 0.24), (0.78, 0.24), (0.78, 0.265), (0.36, 0.265)])
        d.rectangle([P(0.78, 0.58), P(0.87, 0.42)], fill=(*acc, 255))
        mirror_poly((18, 20, 24), [(0.14, 0.14), (0.42, 0.14), (0.46, 0.20), (0.14, 0.20)])
    elif tkey == "redbull":
        # Deep matte navy, bold crimson wedge, golden yellow nose tip & airbox
        mirror_poly(acc, [(0.22, 0.48), (0.56, 0.36), (0.56, 0.30), (0.22, 0.36)])
        d.polygon([P(0.34, 0.58), P(0.50, 0.58), P(0.50, 0.42), P(0.34, 0.42)], fill=(*stp, 255))
        d.rectangle([P(0.88, 0.62), P(1.0, 0.38)], fill=(*stp, 255))
        mirror_poly(stp, [(0.56, 0.34), (0.72, 0.30), (0.72, 0.28), (0.56, 0.31)])
    elif tkey == "mercedes":
        # Silver arrow fade into obsidian carbon + Petronas teal speed ribbons
        arr_tmp = np.array(img, dtype=np.float32)
        u_grid = np.linspace(0.0, 1.0, SIZE, dtype=np.float32)[None, :]
        blend = np.clip((u_grid - 0.34) / 0.26, 0.0, 1.0)[..., None]
        # Keep painted regions blended silver->carbon
        mid = np.zeros((SIZE, SIZE, 1), dtype=np.float32)
        mid[int(0.14 * SIZE) : int(0.86 * SIZE), int(0.14 * SIZE) :, 0] = 1.0
        for c_i in range(3):
            target = sec[c_i] * (1.0 - blend[..., 0]) + pri[c_i] * blend[..., 0]
            arr_tmp[..., c_i] = np.where(mid[..., 0] > 0.5, target, arr_tmp[..., c_i])
        img = Image.fromarray(np.clip(arr_tmp, 0, 255).astype(np.uint8), "RGBA")
        d = ImageDraw.Draw(img)
        mirror_poly(acc, [(0.16, 0.26), (0.86, 0.26), (0.86, 0.29), (0.16, 0.29)])
        mirror_poly(stp, [(0.24, 0.295), (0.84, 0.295), (0.84, 0.31), (0.24, 0.31)])
        d.rectangle([P(0.86, 0.54), P(0.99, 0.46)], fill=(*acc, 255))
    elif tkey == "aston_martin":
        # British Racing Green + sweeping lime aero stripe + exposed carbon rear
        mirror_poly(acc, [(0.18, 0.24), (0.88, 0.36), (0.88, 0.39), (0.18, 0.27)])
        mirror_poly(sec, [(0.14, 0.14), (0.44, 0.14), (0.40, 0.24), (0.14, 0.24)])
        d.rectangle([P(0.28, 0.52), P(0.74, 0.48)], fill=(*acc, 255))
    elif tkey == "alpine":
        # Electric blue + BWT pink sidepod blocks + white pinstripe + carbon lower
        mirror_poly(acc, [(0.34, 0.34), (0.68, 0.34), (0.68, 0.16), (0.34, 0.16)])
        mirror_poly(stp, [(0.68, 0.36), (0.70, 0.36), (0.70, 0.16), (0.68, 0.16)])
        d.rectangle([P(0.88, 0.56), P(1.0, 0.44)], fill=(*acc, 255))
    elif tkey == "williams":
        # Royal blue + deep navy flanks + iconic Duracell copper airbox + Gulf cyan edge
        mirror_poly(sec, [(0.14, 0.14), (0.95, 0.14), (0.95, 0.26), (0.14, 0.26)])
        d.rectangle([P(0.32, 0.59), P(0.50, 0.41)], fill=(*acc, 255))  # Copper Duracell airbox
        d.rectangle([P(0.32, 0.59), P(0.36, 0.41)], fill=(18, 20, 24, 255))
        mirror_poly((0, 178, 232), [(0.56, 0.26), (0.64, 0.26), (0.76, 0.40), (0.68, 0.40)])
        mirror_poly(stp, [(0.64, 0.26), (0.66, 0.26), (0.78, 0.40), (0.76, 0.40)])
    elif tkey == "racing_bulls":
        # Crisp pearl white + cobalt navy rear + bold red slash & royal blue racing bands
        d.rectangle([P(0.0, 1.0), P(0.34, 0.0)], fill=(*sec, 255))
        mirror_poly(stp, [(0.30, 0.38), (0.84, 0.38), (0.84, 0.30), (0.30, 0.30)])
        mirror_poly(acc, [(0.24, 0.39), (0.88, 0.39), (0.88, 0.415), (0.24, 0.415)])
        d.rectangle([P(0.89, 0.60), P(1.0, 0.40)], fill=(*acc, 255))
    elif tkey == "haas":
        # White top, matte black flanks, bold crimson slash & nose band
        mirror_poly(sec, [(0.14, 0.14), (0.92, 0.14), (0.92, 0.30), (0.14, 0.30)])
        mirror_poly(acc, [(0.16, 0.30), (0.88, 0.30), (0.88, 0.335), (0.16, 0.335)])
        d.rectangle([P(0.89, 0.56), P(1.0, 0.44)], fill=(*acc, 255))
    elif tkey == "sauber":
        # Stealth matte carbon with high-vis fluo green blocks
        d.rectangle([P(0.0, 1.0), P(1.0, 0.0)], fill=(*sec, 255))
        carbon_mask[:, :] = True
        d.rectangle([P(0.60, 0.72), P(1.0, 0.28)], fill=(*pri, 255))
        carbon_mask[int(0.28 * SIZE) : int(0.72 * SIZE), int(0.60 * SIZE) :] = False
        mirror_poly(pri, [(0.24, 0.36), (0.56, 0.36), (0.56, 0.18), (0.24, 0.18)])
        d.rectangle([P(0.56, 0.74), P(0.60, 0.26)], fill=(*acc, 255))
    elif tkey == "audi":
        # 2026 Audi Works F1: titanium silver nose/monocoque, carbon rear, sharp lava-red slash
        mirror_poly(sec, [(0.14, 0.14), (0.48, 0.14), (0.42, 0.50), (0.14, 0.50)])
        mirror_poly(acc, [(0.45, 0.14), (0.52, 0.14), (0.46, 0.50), (0.39, 0.50)])
        mirror_poly(acc, [(0.52, 0.30), (0.86, 0.30), (0.86, 0.325), (0.52, 0.325)])
        d.rectangle([P(0.89, 0.60), P(1.0, 0.40)], fill=(*acc, 255))
        # Iconic subtle 4-ring geometric motif hint on engine cover
        for i in range(4):
            cx, cy = P(0.30, 0.44 + i * 0.04)
            d.ellipse((cx - 18, cy - 18, cx + 18, cy + 18), outline=(*stp, 255), width=5)
    elif tkey == "cadillac":
        # Matte obsidian black, brushed silver aero shoulders, gold & Cadillac blue pinstripes
        mirror_poly(sec, [(0.30, 0.40), (0.82, 0.36), (0.82, 0.22), (0.30, 0.20)])
        mirror_poly(acc, [(0.26, 0.40), (0.88, 0.36), (0.88, 0.385), (0.26, 0.425)])
        mirror_poly(stp, [(0.26, 0.375), (0.88, 0.335), (0.88, 0.352), (0.26, 0.392)])
        d.rectangle([P(0.88, 0.56), P(0.98, 0.44)], fill=(*acc, 255))

    # Apply subtle carbon-fiber weave texture across exposed carbon areas
    arr = np.array(img, dtype=np.uint8)
    _add_carbon_weave(arr, carbon_mask)

    # Crisp subtle chassis panel seam lines
    seam_x = [int(u * SIZE) for u in (0.18, 0.38, 0.62, 0.80)]
    for sx in seam_x:
        arr[:, max(0, sx - 1) : min(SIZE, sx + 1), :3] = np.clip(
            arr[:, max(0, sx - 1) : min(SIZE, sx + 1), :3].astype(np.int16) - 22, 0, 255
        ).astype(np.uint8)

    img = Image.fromarray(arr, "RGBA")
    d = ImageDraw.Draw(img)

    # Nose driver number badge (upright from top-down camera looking down at +X nose)
    nx, ny = P(0.825, 0.50)
    d.rounded_rectangle((nx - 58, ny - 62, nx + 58, ny + 62), radius=14, fill=(*num_bg, 255), outline=(*stp, 255), width=4)
    _draw_rotated_text(img, num, (nx, ny), 82, num_fg, angle=-90.0)

    # Shark-fin / engine-cover driver numbers on BOTH flanks (upright un-mirrored on both sides!)
    _draw_rotated_text(img, num, P(0.30, 0.77), 84, text_fg, angle=0.0, stroke=sec, stroke_w=5)
    _draw_rotated_text(img, num, P(0.70, 0.27), 84, text_fg, angle=0.0, stroke=sec, stroke_w=5)

    # Sidepod primary sponsor wordmarks (upright un-mirrored on both sides!)
    side_sponsor = str(cfg["sidepod"])
    nose_sponsor = str(cfg["nose"])
    cover_sponsor = str(cfg["cover"])
    _draw_rotated_text(img, side_sponsor, P(0.55, 0.73), 58, text_fg, angle=0.0, stroke=sec, stroke_w=4)
    _draw_rotated_text(img, side_sponsor, P(0.45, 0.24), 58, text_fg, angle=0.0, stroke=sec, stroke_w=4)
    _draw_rotated_text(img, cover_sponsor, P(0.35, 0.67), 44, acc if tkey != "ferrari" else (20, 22, 26), angle=0.0)
    _draw_rotated_text(img, cover_sponsor, P(0.65, 0.18), 44, acc if tkey != "ferrari" else (20, 22, 26), angle=0.0)
    # Nose top sponsor wordmark (upright from top-down camera)
    _draw_rotated_text(img, nose_sponsor, P(0.71, 0.50), 36, text_fg if tkey not in ("racing_bulls", "haas", "sauber") else (18, 20, 24), angle=-90.0)

    out_path = OUT_DIR / f"{car_id}.png"
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    img.convert("RGB").save(out_path, format="PNG", optimize=True)
    return out_path


def main() -> None:
    data = json.loads(SPEC_PATH.read_text())
    vehicles = data["vehicles"]
    paths = [generate_one(v) for v in vehicles]
    print(f"Generated {len(paths)} 2048x2048 F1 liveries in {OUT_DIR}")


if __name__ == "__main__":
    main()
