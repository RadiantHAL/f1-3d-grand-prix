"""Emissive lighting components & Exhaust_Anchor for F1, GT, Endurance, and Rally vehicles."""

from __future__ import annotations

import math
from typing import Dict, Optional, Tuple

import bmesh
import bpy

from vehicle_base import create_empty, create_mesh_object, ensure_cylinder_between
from vehicle_config import F1CarSpec
from vehicle_geometry import add_box


def build_vehicle_lighting(
    spec: F1CarSpec,
    mats: Dict[str, bpy.types.Material],
    parent: bpy.types.Object,
    col: bpy.types.Collection,
):
    """Create F1 Brake_Lights, Rain_Light, Headlights, and Exhaust_Anchor."""
    half_wb = spec.wheelbase * 0.5
    x_rw = -half_wb - 0.56
    half_span = 0.485 if spec.year >= 2026 else 0.51

    # Brake_Lights — FIA-style vertical LED strips flush along both rear wing endplates
    bm_brk = bmesh.new()
    for side in (-1, 1):
        add_box(bm_brk, (x_rw - 0.205, side * half_span, 0.80), (0.014, 0.018, 0.28))
    brake_lights = create_mesh_object("Brake_Lights", bm_brk, mats["brake_light"], parent=parent, col=col)

    # Rain_Light — central flashing ERS/wet LED bar flush on rear crash impact structure
    bm_rain = bmesh.new()
    add_box(bm_rain, (-half_wb - 0.618, 0.0, 0.27), (0.016, 0.036, 0.135))
    rain_light = create_mesh_object("Rain_Light", bm_rain, mats["rain_light"], parent=parent, col=col)

    # Headlights — subtle forward telemetry/pit LED indicator strips on bulkhead nose flanks
    bm_hl = bmesh.new()
    for side in (-1, 1):
        add_box(bm_hl, (half_wb + 0.12, side * 0.16, 0.43), (0.055, 0.018, 0.014))
    headlights = create_mesh_object("Headlights", bm_hl, mats["headlight"], parent=parent, col=col)

    # Exhaust_Anchor — empty positioned directly at rear exhaust tailpipe exit
    exhaust_anchor = create_empty(
        "Exhaust_Anchor",
        location=(-half_wb - 0.58, 0.0, 0.38),
        parent=parent,
        col=col,
        display_size=0.08,
    )
    return brake_lights, rain_light, headlights, exhaust_anchor


def build_closed_cockpit_lighting(
    spec,
    mats: Dict[str, bpy.types.Material],
    parent: bpy.types.Object,
    col: bpy.types.Collection,
    *,
    front_x: float,
    rear_x: float,
    half_w: float,
    hl_z: float,
    tail_z: float,
    tail_style: str = "slim",
    aux_pod: bool = False,
    pod_x: Optional[float] = None,
    pod_z: Optional[float] = None,
    headlight_style: str = "blade",
    exhaust_pos: Optional[Tuple[float, float, float]] = None,
    rain_z: float = 0.34,
):
    """Build model-specific emissive DRL/headlights, rear light signatures, FIA rain light & optional Rally light pod."""
    bm_hl = bmesh.new()
    bm_brk = bmesh.new()
    bm_rain = bmesh.new()

    def bar(bm, a, b, r, seg=8):
        ensure_cylinder_between(bm, a, b, r, r, segments=seg)

    for s in (-1, 1):
        hy = s * half_w * 0.68
        if headlight_style == "round_rally":
            bar(bm_hl, (front_x - 0.06, hy, hl_z), (front_x + 0.01, hy, hl_z), 0.072, 12)
        elif headlight_style == "quad":
            for dx in (-0.04, 0.04):
                for dy in (-0.055, 0.055):
                    add_box(bm_hl, (front_x + dx, hy + dy, hl_z), (0.045, 0.042, 0.032))
        elif headlight_style == "vertical":
            bar(bm_hl, (front_x - 0.02, hy, hl_z - 0.09), (front_x - 0.02, hy, hl_z + 0.09), 0.018, 8)
            bar(bm_hl, (front_x - 0.03, hy + s * 0.055, hl_z - 0.07), (front_x - 0.03, hy + s * 0.055, hl_z + 0.06), 0.014, 8)
        elif headlight_style == "y_blade":
            bar(bm_hl, (front_x - 0.14, hy - s * 0.06, hl_z), (front_x - 0.02, hy, hl_z), 0.016, 8)
            bar(bm_hl, (front_x - 0.02, hy, hl_z), (front_x + 0.01, hy + s * 0.08, hl_z + 0.03), 0.014, 8)
            bar(bm_hl, (front_x - 0.02, hy, hl_z), (front_x + 0.01, hy + s * 0.08, hl_z - 0.03), 0.014, 8)
        elif headlight_style == "rect_classic":
            add_box(bm_hl, (front_x - 0.02, hy, hl_z), (0.06, 0.24, 0.095))
        else:  # sleek modern blade DRL
            add_box(bm_hl, (front_x - 0.03, hy, hl_z), (0.10, 0.26, 0.048))
            bar(bm_hl, (front_x - 0.07, hy + s * 0.12, hl_z + 0.01), (front_x + 0.01, hy - s * 0.11, hl_z - 0.01), 0.013, 8)

    # Rear tail light signatures
    for s in (-1, 1):
        ty = s * half_w * 0.64
        if tail_style == "tri":
            for j in (-1, 0, 1):
                add_box(bm_brk, (rear_x - 0.008, ty + j * 0.075, tail_z), (0.022, 0.036, 0.15))
        elif tail_style == "ring":
            for ang_i in range(8):
                a0 = math.tau * ang_i / 8
                a1 = math.tau * (ang_i + 1) / 8
                bar(
                    bm_brk,
                    (rear_x - 0.008, ty + 0.055 * math.cos(a0), tail_z + 0.055 * math.sin(a0)),
                    (rear_x - 0.008, ty + 0.055 * math.cos(a1), tail_z + 0.055 * math.sin(a1)),
                    0.012,
                    6,
                )
        elif tail_style == "y":
            bar(bm_brk, (rear_x - 0.008, ty, tail_z), (rear_x - 0.008, ty - s * 0.13, tail_z + 0.06), 0.015, 8)
            bar(bm_brk, (rear_x - 0.008, ty, tail_z), (rear_x - 0.008, ty + s * 0.13, tail_z), 0.015, 8)
            bar(bm_brk, (rear_x - 0.008, ty, tail_z), (rear_x - 0.008, ty - s * 0.06, tail_z - 0.07), 0.015, 8)
        elif tail_style == "vertical_rally":
            add_box(bm_brk, (rear_x - 0.008, ty + s * 0.08, tail_z + 0.06), (0.028, 0.075, 0.24))
        elif tail_style == "hatch_wing":
            add_box(bm_brk, (rear_x - 0.008, ty, tail_z), (0.028, 0.28, 0.08))
            add_box(bm_brk, (rear_x - 0.008, ty + s * 0.11, tail_z + 0.07), (0.024, 0.05, 0.14))
        elif tail_style == "bar":
            add_box(bm_brk, (rear_x - 0.008, ty, tail_z), (0.022, 0.28, 0.030))
        else:
            add_box(bm_brk, (rear_x - 0.008, ty, tail_z), (0.022, 0.34, 0.040))

    if tail_style == "bar":
        add_box(bm_brk, (rear_x - 0.008, 0.0, tail_z), (0.020, half_w * 1.15, 0.026))

    # Central FIA rain light
    add_box(bm_rain, (rear_x - 0.014, 0.0, rain_z), (0.026, 0.10, 0.052))

    hl_obj = create_mesh_object("Headlights", bm_hl, mats["headlight"], parent=parent, col=col)
    brk_obj = create_mesh_object("Brake_Lights", bm_brk, mats["brake_light"], parent=parent, col=col)
    rain_obj = create_mesh_object("Rain_Light", bm_rain, mats["rain_light"], parent=parent, col=col)

    # Optional detachable 4-lamp hood rally light pod
    pod_obj = None
    if aux_pod:
        px = pod_x if pod_x is not None else (front_x - 0.24)
        pz = pod_z if pod_z is not None else (hl_z + 0.14)
        bm_pod_case = bmesh.new()
        bm_pod_led = bmesh.new()
        add_box(bm_pod_case, (px - 0.04, 0.0, pz - 0.015), (0.14, 0.84, 0.045))
        for ay in (-0.30, -0.10, 0.10, 0.30):
            ensure_cylinder_between(bm_pod_case, (px - 0.09, ay, pz), (px + 0.02, ay, pz), 0.072, 0.078, segments=12)
            ensure_cylinder_between(bm_pod_led, (px + 0.015, ay, pz), (px + 0.030, ay, pz), 0.064, 0.066, segments=12)
        pod_obj = create_mesh_object("Rally_LightPod", bm_pod_case, mats["carbon_matte"], parent=parent, col=col)
        create_mesh_object("Rally_LightPod_Lenses", bm_pod_led, mats["headlight"], parent=pod_obj, col=col)

    ex = exhaust_pos if exhaust_pos is not None else (rear_x - 0.02, 0.0, 0.32)
    exhaust_anchor = create_empty("Exhaust_Anchor", location=ex, parent=parent, col=col, display_size=0.07)

    # Boost headlight emission slightly on night-stage/closed-cockpit racers
    hb = mats["headlight"].node_tree.nodes.get("Principled BSDF")
    if hb and "Emission Strength" in hb.inputs:
        hb.inputs["Emission Strength"].default_value = max(float(hb.inputs["Emission Strength"].default_value), 5.5)

    return brk_obj, rain_obj, hl_obj, exhaust_anchor, pod_obj
