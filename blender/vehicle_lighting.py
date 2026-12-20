"""Emissive lighting components & Exhaust_Anchor for Formula 1 vehicles."""

from __future__ import annotations

from typing import Dict

import bmesh
import bpy

from vehicle_base import create_empty, create_mesh_object
from vehicle_config import F1CarSpec
from vehicle_geometry import add_box


def build_vehicle_lighting(
    spec: F1CarSpec,
    mats: Dict[str, bpy.types.Material],
    parent: bpy.types.Object,
    col: bpy.types.Collection,
):
    """Create Brake_Lights, Rain_Light, Headlights, and Exhaust_Anchor."""
    half_wb = spec.wheelbase * 0.5
    x_rw = -half_wb - 0.56
    half_span = 0.505

    # Brake_Lights — FIA-style vertical LED strips along both rear wing endplates
    bm_brk = bmesh.new()
    for side in (-1, 1):
        add_box(bm_brk, (x_rw - 0.215, side * half_span, 0.68), (0.014, 0.018, 0.34))
    brake_lights = create_mesh_object("Brake_Lights", bm_brk, mats["brake_light"], parent=parent, col=col)

    # Rain_Light — central flashing ERS/wet LED bar on rear crash impact structure
    bm_rain = bmesh.new()
    add_box(bm_rain, (-half_wb - 0.625, 0.0, 0.28), (0.016, 0.036, 0.135))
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
