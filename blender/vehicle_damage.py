"""Modular damage-zone metadata tagging for runtime detachment & visual wear."""

from __future__ import annotations

import bpy


DAMAGE_ZONES = {
    "Aero_FrontWing": {"zone": "front_wing", "detachable": True, "aero_loss_weight": 0.45},
    "Aero_RearWing": {"zone": "rear_wing", "detachable": True, "aero_loss_weight": 0.40},
    "Aero_Diffuser": {"zone": "floor", "detachable": False, "aero_loss_weight": 0.35},
    "Body_Shell": {"zone": "chassis", "detachable": False, "aero_loss_weight": 0.15},
    "Susp_FL": {"zone": "susp_fl", "detachable": False, "aero_loss_weight": 0.10},
    "Susp_FR": {"zone": "susp_fr", "detachable": False, "aero_loss_weight": 0.10},
    "Susp_RL": {"zone": "susp_rl", "detachable": False, "aero_loss_weight": 0.10},
    "Susp_RR": {"zone": "susp_rr", "detachable": False, "aero_loss_weight": 0.10},
}


def tag_damage_zones(root: bpy.types.Object) -> None:
    for obj in [root] + list(root.children_recursive):
        cfg = DAMAGE_ZONES.get(obj.name)
        if cfg:
            obj["damage_zone"] = cfg["zone"]
            obj["detachable"] = cfg["detachable"]
            obj["aero_loss_weight"] = cfg["aero_loss_weight"]
