"""Composite Blender studio tiles into labeled F1 verification sheets on neutral grey."""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
TILE_DIR = ROOT / "blender" / "output_models" / "_f1_tiles"
OUT_DIR = ROOT / "blender" / "output_models"
SPEC_PATH = ROOT / "blender" / "specs" / "f1.json"

FONT_BOLD = "/System/Library/Fonts/Supplemental/Arial Black.ttf"
FONT_REG = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"
if not os.path.exists(FONT_BOLD):
    FONT_BOLD = "/Library/Fonts/Arial Unicode.ttf"
if not os.path.exists(FONT_REG):
    FONT_REG = FONT_BOLD

GREY = (154, 158, 164)

SPONSORS = {
    "mclaren": "OKX · Chrome · MasterCard",
    "ferrari": "HP · Shell · UniCredit",
    "redbull": "Oracle · Bybit · Mobil 1",
    "mercedes": "Petronas · INEOS · TeamViewer",
    "aston_martin": "Aramco · Cognizant · Valvoline",
    "alpine": "BWT · Castrol · Eni",
    "williams": "Atlassian · Duracell · Gulf",
    "racing_bulls": "Visa · Cash App · Tudor",
    "haas": "MoneyGram · Toyota GR",
    "sauber": "Stake · Kick",
    "audi": "Audi Sport · Revolut · Castrol",
    "cadillac": "Cadillac · TWG · GM",
}


def _font(sz: int, heavy: bool = True):
    try:
        return ImageFont.truetype(FONT_BOLD if heavy else FONT_REG, sz)
    except OSError:
        return ImageFont.load_default()


def _paste_rgba(sheet: Image.Image, path: Path, x: int, y: int, target_w: int, target_h: int) -> None:
    if not path.exists():
        d = ImageDraw.Draw(sheet)
        d.rectangle((x, y, x + target_w, y + target_h), outline=(90, 94, 100), width=2)
        d.text((x + target_w // 2, y + target_h // 2), f"MISSING: {path.name}", fill=(30, 30, 30), font=_font(24), anchor="mm")
        return
    im = Image.open(path).convert("RGBA")
    im = im.resize((target_w, target_h), Image.Resampling.LANCZOS)
    sheet.paste(im, (x, y), im)


def build_spec_sheet() -> Path:
    W, H = 2320, 2140
    sheet = Image.new("RGB", (W, H), GREY)
    d = ImageDraw.Draw(sheet)

    d.rectangle((0, 0, W, 104), fill=(18, 22, 28))
    d.text((W // 2, 40), "F1 2025 vs 2026 REGULATIONS & MODULAR DAMAGE VERIFICATION", fill=(255, 255, 255), font=_font(40), anchor="mm")
    d.text((W // 2, 80), "Blender 5.3.1 Headless Export · 2048x2048 Liveries · Ground-Effect vs Nimble Active-Aero", fill=(186, 194, 204), font=_font(22, heavy=False), anchor="mm")

    # Column headers
    d.text((590, 146), "MODEL A — 2025 F1 SPEC (FERRARI SF-25 #16)", fill=(16, 18, 22), font=_font(28), anchor="mm")
    d.text((590, 178), "3600mm WB × 2000mm W · 4-El FW · Over-Wheel Winglets · Venturi Floor · Beam Wing", fill=(40, 44, 52), font=_font(18, heavy=False), anchor="mm")

    d.text((1730, 146), "MODEL B — 2026 F1 SPEC (McLAREN MCL40 #4)", fill=(16, 18, 22), font=_font(28), anchor="mm")
    d.text((1730, 178), "3400mm WB × 1900mm W · 2-El Active FW · Wake Boards · Narrow Tyres (-25/-30mm) · NO Beam Wing", fill=(40, 44, 52), font=_font(18, heavy=False), anchor="mm")

    # Divider line
    d.line((1160, 120, 1160, H - 20), fill=(110, 115, 122), width=3)

    # Row 1: Front 3/4
    _paste_rgba(sheet, TILE_DIR / "2025_34.png", 40, 204, 1100, 560)
    _paste_rgba(sheet, TILE_DIR / "2026_34.png", 1180, 204, 1100, 560)

    # Row 2: Pure Side Profile
    d.text((80, 778), "SIDE PROFILE — 3600mm WB", fill=(20, 22, 26), font=_font(20), anchor="lm")
    d.text((1220, 778), "SIDE PROFILE — 3400mm WB (200mm SHORTER)", fill=(20, 22, 26), font=_font(20), anchor="lm")
    _paste_rgba(sheet, TILE_DIR / "2025_side.png", 40, 796, 1100, 340)
    _paste_rgba(sheet, TILE_DIR / "2026_side.png", 1180, 796, 1100, 340)

    # Row 3: Top-Down Comparison
    d.text((80, 1154), "TOP-DOWN — 2000mm WIDE · FULL 1.96m FW · 1.60m FLOOR", fill=(20, 22, 26), font=_font(20), anchor="lm")
    d.text((1220, 1154), "TOP-DOWN — 1900mm WIDE · 1.80m FW · 1.44m FLOOR · NARROW TYRES", fill=(20, 22, 26), font=_font(20), anchor="lm")
    _paste_rgba(sheet, TILE_DIR / "2025_top.png", 40, 1172, 1100, 360)
    _paste_rgba(sheet, TILE_DIR / "2026_top.png", 1180, 1172, 1100, 360)

    # Row 4: Damage Preview & Active Aero
    d.text((590, 1564), "DAMAGE PREVIEW — STAGE 3 FW · DEFLATED FL · SHREDDED RL · SIDEPOD/FLOOR DMG", fill=(160, 12, 20), font=_font(21), anchor="mm")
    d.text((1730, 1564), "2026 ACTIVE AERO — X-MODE OPEN (MOVABLE FRONT FLAPS + 3-EL REAR WING)", fill=(16, 18, 22), font=_font(21), anchor="mm")
    _paste_rgba(sheet, TILE_DIR / "damage_2025.png", 40, 1584, 1100, 520)
    _paste_rgba(sheet, TILE_DIR / "active_2026.png", 1180, 1584, 1100, 520)

    out = OUT_DIR / "f1_spec_damage_comparison.png"
    sheet.save(out, format="PNG")
    print(f"Saved {out}")
    return out


def build_grid_sheet() -> Path:
    vehicles = json.loads(SPEC_PATH.read_text())["vehicles"]
    v25 = [v for v in vehicles if int(v.get("year", 2025)) == 2025 and v["id"] != "cadillac_c25"]
    v26 = [v for v in vehicles if int(v.get("year", 2025)) == 2026]
    rows = [(v25, "2025 F1 GRID (10 TEAMS — GROUND-EFFECT ERA)"), (v26, "2026 F1 GRID (11 TEAMS — AUDI WORKS + CADILLAC F1)")]

    TW, TH, LABEL = 560, 315, 76
    COLS = 4
    W = COLS * TW + (COLS + 1) * 20
    H = 110 + (3 * (TH + LABEL) + 64) + (3 * (TH + LABEL) + 84)
    sheet = Image.new("RGB", (W, H), GREY)
    d = ImageDraw.Draw(sheet)

    d.rectangle((0, 0, W, 92), fill=(18, 22, 28))
    d.text((W // 2, 34), "F1 2025 & 2026 FULL GRID LIVERIES — ALL 21 TEAM ENTRIES", fill=(255, 255, 255), font=_font(36), anchor="mm")
    d.text((W // 2, 70), "2048x2048 UV-Mapped PNGs · Unique Sponsors · Driver Numbers · T-Cam Colors (Black D1 / Fluo-Yellow D2)", fill=(186, 194, 204), font=_font(20, heavy=False), anchor="mm")

    y_cur = 112
    for group, heading in rows:
        d.rectangle((20, y_cur, W - 20, y_cur + 42), fill=(30, 34, 42))
        d.text((40, y_cur + 21), heading, fill=(255, 255, 255), font=_font(22), anchor="lm")
        y_cur += 54
        for idx, v in enumerate(group):
            col = idx % COLS
            row = idx // COLS
            x = 20 + col * (TW + 20)
            y = y_cur + row * (TH + LABEL)
            _paste_rgba(sheet, TILE_DIR / f"grid_{v['id']}.png", x, y, TW, TH)
            tkey = next((k for k in SPONSORS if v["id"].startswith(k)), "mclaren")
            tcam = (v.get("extra") or {}).get("t_cam_color", "black")
            tcam_col = (224, 250, 12) if tcam == "yellow" else (18, 20, 24)
            # Label strip
            d.text((x + 8, y + TH + 8), f"{v['display_name']}  #{v['number']}  —  {v['team_label']}", fill=(14, 16, 20), font=_font(18), anchor="lt")
            d.text((x + 8, y + TH + 34), SPONSORS[tkey], fill=(38, 42, 48), font=_font(15, heavy=False), anchor="lt")
            d.rectangle((x + TW - 110, y + TH + 34, x + TW - 90, y + TH + 52), fill=tcam_col, outline=(20, 22, 26))
            d.text((x + TW - 84, y + TH + 43), f"T-CAM", fill=(20, 22, 26), font=_font(13), anchor="lm")
        y_cur += 3 * (TH + LABEL) + 18

    out = OUT_DIR / "f1_full_grid_liveries.png"
    sheet.save(out, format="PNG")
    print(f"Saved {out}")
    return out


if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else "both"
    if mode in ("spec", "both"):
        build_spec_sheet()
    if mode in ("grid", "both"):
        build_grid_sheet()
