"""Procedural original motorsport livery texture generator (packed into GLB).

Generates crisp 1024x512 RGBA PNG-packed textures mapped to body UV space:
  U = 0.0 (rear) -> 1.0 (nose)
  V = 0.0 (right) -> 0.5 (centerline) -> 1.0 (left)
"""

from __future__ import annotations

import os
import bpy
import numpy as np

from vehicle_config import F1CarSpec


def generate_livery_texture(spec: F1CarSpec, cache_dir: str) -> bpy.types.Image:
    """Load the crisp 2048x2048 PNG livery when available, else generate procedural fallback."""
    if spec.category in ("f1", "nascar"):
        livery_png = os.path.join(
            os.path.dirname(os.path.abspath(__file__)), "liveries", spec.category, f"{spec.id}.png"
        )
        if spec.category == "nascar" and not os.path.exists(livery_png):
            from nascar_livery_gen import generate_nascar_livery_png
            generate_nascar_livery_png(spec, livery_png)
        if os.path.exists(livery_png):
            img_name = f"Tex_{spec.id}_Livery"
            if img_name in bpy.data.images:
                bpy.data.images.remove(bpy.data.images[img_name])
            bpy_img = bpy.data.images.load(livery_png)
            bpy_img.name = img_name
            try:
                bpy_img.pack()
            except Exception:
                pass
            return bpy_img

    w, h = 1024, 512
    u_1d = np.linspace(0.0, 1.0, w, dtype=np.float32)
    v_1d = np.linspace(0.0, 1.0, h, dtype=np.float32)
    u, v = np.meshgrid(u_1d, v_1d)  # both (H, W)
    sym_v = np.abs(v - 0.5) * 2.0  # 0 at centerline, 1 at outer edge

    pri = np.array(spec.primary_color[:3], dtype=np.float32)
    sec = np.array(spec.secondary_color[:3], dtype=np.float32)
    acc = np.array(spec.accent_color[:3], dtype=np.float32)
    stp = np.array(spec.stripe_color[:3], dtype=np.float32)

    img = np.empty((h, w, 4), dtype=np.float32)
    img[..., :3] = pri
    img[..., 3] = 1.0

    # Carbon lower flanks & rear packaging (shared realistic motorsport base)
    carbon_mask = (sym_v > 0.72) | (u < 0.14)
    img[carbon_mask, :3] = sec

    pat = spec.livery_pattern
    if pat == "diagonal_block":
        # Papaya-style sweeping angular carbon sidepod cutout + cyan stripe
        diag = (u < (0.44 + 0.25 * sym_v)) & (sym_v > 0.20)
        img[diag, :3] = sec
        accent_band = (np.abs((u - 0.44 - 0.25 * sym_v)) < 0.022) & (sym_v > 0.20) & (sym_v < 0.74)
        img[accent_band, :3] = acc
        nose_tip = u > 0.90
        img[nose_tip, :3] = pri
        spine = (sym_v < 0.05) & (u > 0.18) & (u < 0.76)
        img[spine, :3] = stp

    elif pat == "classic_stripe":
        # Scuderia-inspired red body with crisp white rear band & yellow pinstripe
        rear_band = (u > 0.20) & (u < 0.34) & (sym_v < 0.65)
        img[rear_band, :3] = acc
        pin = (np.abs(u - 0.345) < 0.008) & (sym_v < 0.68)
        img[pin, :3] = stp
        side_flash = (sym_v > 0.46) & (sym_v < 0.50) & (u > 0.34) & (u < 0.76)
        img[side_flash, :3] = stp
        nose_num_box = (u > 0.78) & (u < 0.87) & (sym_v < 0.14)
        img[nose_num_box, :3] = acc

    elif pat == "bull_wedge":
        # Deep matte navy with bold crimson wedge & golden nose cone tip
        wedge = (u < 0.58) & (sym_v < (0.46 - 0.32 * u))
        img[wedge, :3] = acc
        gold_nose = u > 0.89
        img[gold_nose, :3] = stp
        side_slash = (np.abs(sym_v - (0.55 - 0.28 * u)) < 0.03) & (u > 0.22) & (u < 0.72)
        img[side_slash, :3] = acc
        airbox_gold = (u > 0.36) & (u < 0.50) & (sym_v < 0.13)
        img[airbox_gold, :3] = stp

    elif pat == "arrow_fade":
        # Brushed silver fading cleanly into obsidian carbon with electric teal spine
        blend = np.clip((u - 0.40) / 0.25, 0.0, 1.0)
        for c in range(3):
            img[..., c] = sec[c] * (1.0 - blend) + pri[c] * blend
        teal_stripe = (np.abs(sym_v - 0.22) < 0.025) & (u > 0.18) & (u < 0.84)
        img[teal_stripe, :3] = acc
        nose_teal = (u > 0.86) & (sym_v < 0.08)
        img[nose_teal, :3] = acc

    elif pat == "swept_wing":
        # British racing green with sweeping lime wingline
        lime_line = (np.abs(sym_v - (0.28 + 0.38 * (1.0 - u))) < 0.022) & (u > 0.20) & (u < 0.88)
        img[lime_line, :3] = acc
        side_carbon = (u < 0.42) & (sym_v > 0.55)
        img[side_carbon, :3] = sec
        top_edge = (sym_v < 0.04) & (u > 0.25) & (u < 0.72)
        img[top_edge, :3] = acc

    elif pat == "tricolor":
        # Blue center / carbon lower / pink sidepod accent blocks
        pink_block = (u > 0.36) & (u < 0.68) & (sym_v > 0.34) & (sym_v < 0.72)
        img[pink_block, :3] = acc
        white_pin = (np.abs(u - 0.68) < 0.012) & (sym_v > 0.30) & (sym_v < 0.72)
        img[white_pin, :3] = stp

    elif pat == "vertical_split":
        # Crisp white nose/top, dark slate flanks, bold red slash
        flank = sym_v > 0.42
        img[flank, :3] = sec
        red_slash = (np.abs(sym_v - 0.42) < 0.028) & (u > 0.16) & (u < 0.88)
        img[red_slash, :3] = acc
        red_nose = u > 0.90
        img[red_nose, :3] = acc

    elif pat == "twin_band":
        # Pearl white with cobalt navy rear & twin blue/red racing stripes
        navy_rear = u < 0.36
        img[navy_rear, :3] = sec
        blue_band = (sym_v > 0.24) & (sym_v < 0.36) & (u > 0.30) & (u < 0.84)
        img[blue_band, :3] = stp
        red_trim = (np.abs(sym_v - 0.23) < 0.014) & (u > 0.24) & (u < 0.88)
        img[red_trim, :3] = acc

    elif pat == "chevron_split":
        # Royal blue body with forward chevron cyan & white racing lines
        chev = (u > (0.58 - 0.36 * sym_v)) & (u < (0.64 - 0.36 * sym_v))
        img[chev, :3] = acc
        navy_low = sym_v > 0.54
        img[navy_low, :3] = sec
        white_edge = (np.abs(u - (0.64 - 0.36 * sym_v)) < 0.010)
        img[white_edge, :3] = stp

    elif pat == "halo_panel":
        # Stealth matte carbon body with bright signal green energy blocks
        img[..., :3] = sec
        green_front = (u > 0.62) & (sym_v < 0.52)
        img[green_front, :3] = pri
        green_side = (u > 0.24) & (u < 0.56) & (sym_v > 0.30) & (sym_v < 0.64)
        img[green_side, :3] = pri
        diag_bar = (np.abs(u - 0.58 + 0.18 * sym_v) < 0.025) & (sym_v < 0.72)
        img[diag_bar, :3] = acc

    elif pat == "cadillac_gold":
        # Obsidian carbon rear/flanks, metallic gold monocoque/nose/sidepods, white & crimson crest stripes
        img[..., :3] = pri
        rear_carbon = (u < 0.30) | (sym_v > 0.68)
        img[rear_carbon, :3] = sec
        crest_white = (np.abs(sym_v - (0.28 + 0.24 * (1.0 - u))) < 0.016) & (u > 0.26) & (u < 0.88)
        img[crest_white, :3] = stp
        crest_red = (np.abs(sym_v - (0.31 + 0.24 * (1.0 - u))) < 0.014) & (u > 0.28) & (u < 0.84)
        img[crest_red, :3] = acc
        spine = (sym_v < 0.055) & (u > 0.30) & (u < 0.90)
        img[spine, :3] = sec

    elif pat == "audi_works":
        # 2026 Audi Works F1: titanium silver front/top, obsidian carbon rear/sidepods, bold lava-red slash & nose accent
        img[..., :3] = pri
        rear_carbon = (u < (0.48 - 0.16 * sym_v)) | (sym_v > 0.72)
        img[rear_carbon, :3] = sec
        lava_slash = (np.abs(u - (0.48 - 0.16 * sym_v)) < 0.032) & (sym_v < 0.74)
        img[lava_slash, :3] = acc
        nose_tip = u > 0.90
        img[nose_tip, :3] = acc
        side_flash = (sym_v > 0.42) & (sym_v < 0.46) & (u > 0.50) & (u < 0.86)
        img[side_flash, :3] = acc

    # Subtle panel-seam lines & carbon micro-weave texture across dark areas
    weave = 0.015 * (np.sin(u * 380.0) * np.sin(v * 190.0))
    is_dark = np.mean(img[..., :3], axis=-1) < 0.11
    for c in range(3):
        img[..., c] = np.where(is_dark, np.clip(img[..., c] + weave, 0.01, 1.0), img[..., c])

    # Crisp subtle longitudinal & bulkhead panel seams
    seam = (np.abs(u - 0.72) < 0.0025) | (np.abs(u - 0.48) < 0.0025) | (np.abs(u - 0.22) < 0.0025)
    img[seam, :3] *= 0.68

    # Save PNG cleanly and reload packed into Blender
    os.makedirs(cache_dir, exist_ok=True)
    png_path = os.path.join(cache_dir, f"{spec.id}_livery.png")
    bl_img = bpy.data.images.new(name=f"{spec.id}_LiveryTex", width=w, height=h, alpha=True)
    bl_img.pixels.foreach_set(img.ravel().tolist())
    bl_img.filepath_raw = png_path
    bl_img.file_format = "PNG"
    bl_img.save()
    bl_img.pack()
    return bl_img
