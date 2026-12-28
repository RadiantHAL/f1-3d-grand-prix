"""Unified closed-cockpit GT / GT3 / GT4 / GT2 / GTE / CUP vehicle entrypoint.

Delegates all 37 vehicles in blender/specs/gt.json to the consolidated 1:1
continuous-skin builder in blender/vehicle_gt3.py (zero generic box fallbacks).
"""

from __future__ import annotations

from typing import Dict

import bpy

from vehicle_config import GTCarSpec
from vehicle_gt3 import build_gt3


def build_gt_vehicle(
    spec: GTCarSpec,
    mats: Dict[str, bpy.types.Material],
    chassis_root: bpy.types.Object,
    col: bpy.types.Collection,
) -> None:
    build_gt3(spec, mats, chassis_root, col)
