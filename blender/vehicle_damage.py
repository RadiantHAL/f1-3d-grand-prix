"""Modular zero-noise damage-zone metadata tagging for runtime detachment & visual wear.

Strict Anti-Distortion Rules:
- ZERO random vertex displacement, Perlin/Simplex noise, or mesh crumpling.
- Locked local pivots: cracked parts tilt/droop inward/downward within max_droop_deg (<= 10.0).
- Deterministic 3-stage part state machine: intact -> cracked -> detached.
"""

from __future__ import annotations

import bpy


DAMAGE_ZONES = {
    "Aero_FrontWing": {
        "zone": "front_wing",
        "detachable": True,
        "aero_loss_weight": 0.45,
        "max_droop_deg": 10.0,
        "vertex_noise": False,
        "stages": "intact,cracked,detached",
    },
    "Aero_RearWing": {
        "zone": "rear_wing",
        "detachable": True,
        "aero_loss_weight": 0.40,
        "max_droop_deg": 9.0,
        "vertex_noise": False,
        "stages": "intact,cracked,detached",
    },
    "Aero_Diffuser": {
        "zone": "floor",
        "detachable": False,
        "aero_loss_weight": 0.35,
        "max_droop_deg": 5.0,
        "vertex_noise": False,
        "stages": "intact,cracked",
    },
    "Body_FrontBumper": {
        "zone": "front_bumper",
        "detachable": True,
        "aero_loss_weight": 0.25,
        "max_droop_deg": 10.0,
        "vertex_noise": False,
        "stages": "intact,cracked,detached",
    },
    "Body_RearBumper": {
        "zone": "rear_bumper",
        "detachable": True,
        "aero_loss_weight": 0.20,
        "max_droop_deg": 10.0,
        "vertex_noise": False,
        "stages": "intact,cracked,detached",
    },
    "Body_Hood": {
        "zone": "hood",
        "detachable": True,
        "aero_loss_weight": 0.12,
        "max_droop_deg": 9.0,
        "vertex_noise": False,
        "stages": "intact,cracked,detached",
    },
    "Door_L": {
        "zone": "door_l",
        "detachable": True,
        "aero_loss_weight": 0.08,
        "max_droop_deg": 6.0,
        "vertex_noise": False,
        "stages": "intact,cracked,detached",
    },
    "Door_R": {
        "zone": "door_r",
        "detachable": True,
        "aero_loss_weight": 0.08,
        "max_droop_deg": 6.0,
        "vertex_noise": False,
        "stages": "intact,cracked,detached",
    },
    "Rally_LightPod": {
        "zone": "light_pod",
        "detachable": True,
        "aero_loss_weight": 0.05,
        "max_droop_deg": 8.0,
        "vertex_noise": False,
        "stages": "intact,cracked,detached",
    },
    "Body_Windshield": {
        "zone": "windshield",
        "detachable": False,
        "aero_loss_weight": 0.02,
        "max_droop_deg": 0.0,
        "vertex_noise": False,
        "stages": "intact,cracked",
    },
    "Body_Mudflaps": {
        "zone": "mudflaps",
        "detachable": True,
        "aero_loss_weight": 0.02,
        "max_droop_deg": 12.0,
        "vertex_noise": False,
        "stages": "intact,cracked,detached",
    },
    "Light_Headlights": {
        "zone": "headlights",
        "detachable": False,
        "aero_loss_weight": 0.0,
        "max_droop_deg": 0.0,
        "vertex_noise": False,
        "stages": "intact,cracked",
    },
    "Body_Shell": {
        "zone": "chassis",
        "detachable": False,
        "aero_loss_weight": 0.15,
        "max_droop_deg": 0.0,
        "vertex_noise": False,
        "stages": "intact,cracked",
    },
    "Susp_FL": {"zone": "susp_fl", "detachable": False, "aero_loss_weight": 0.10, "max_droop_deg": 5.0, "vertex_noise": False, "stages": "intact,cracked"},
    "Susp_FR": {"zone": "susp_fr", "detachable": False, "aero_loss_weight": 0.10, "max_droop_deg": 5.0, "vertex_noise": False, "stages": "intact,cracked"},
    "Susp_RL": {"zone": "susp_rl", "detachable": False, "aero_loss_weight": 0.10, "max_droop_deg": 5.0, "vertex_noise": False, "stages": "intact,cracked"},
    "Susp_RR": {"zone": "susp_rr", "detachable": False, "aero_loss_weight": 0.10, "max_droop_deg": 5.0, "vertex_noise": False, "stages": "intact,cracked"},
    "front_wing_main": {"zone": "front_wing_main", "detachable": True, "aero_loss_weight": 0.35, "max_droop_deg": 10.0, "vertex_noise": False, "stages": "intact,cracked,detached"},
    "front_wing_flap_L": {"zone": "front_wing_flap_l", "detachable": True, "aero_loss_weight": 0.12, "max_droop_deg": 8.0, "vertex_noise": False, "stages": "intact,cracked,detached"},
    "front_wing_flap_R": {"zone": "front_wing_flap_r", "detachable": True, "aero_loss_weight": 0.12, "max_droop_deg": 8.0, "vertex_noise": False, "stages": "intact,cracked,detached"},
    "front_wing_endplate_L": {"zone": "front_wing_ep_l", "detachable": True, "aero_loss_weight": 0.06, "max_droop_deg": 8.0, "vertex_noise": False, "stages": "intact,cracked,detached"},
    "front_wing_endplate_R": {"zone": "front_wing_ep_r", "detachable": True, "aero_loss_weight": 0.06, "max_droop_deg": 8.0, "vertex_noise": False, "stages": "intact,cracked,detached"},
    "rear_wing_assembly": {"zone": "rear_wing_main", "detachable": True, "aero_loss_weight": 0.35, "max_droop_deg": 9.0, "vertex_noise": False, "stages": "intact,cracked,detached"},
    "rear_wing_endplate_L": {"zone": "rear_wing_ep_l", "detachable": True, "aero_loss_weight": 0.08, "max_droop_deg": 8.0, "vertex_noise": False, "stages": "intact,cracked,detached"},
    "rear_wing_endplate_R": {"zone": "rear_wing_ep_r", "detachable": True, "aero_loss_weight": 0.08, "max_droop_deg": 8.0, "vertex_noise": False, "stages": "intact,cracked,detached"},
    "sidepod_damage_L": {"zone": "sidepod_l", "detachable": False, "aero_loss_weight": 0.12, "max_droop_deg": 0.0, "vertex_noise": False, "stages": "intact,cracked"},
    "sidepod_damage_R": {"zone": "sidepod_r", "detachable": False, "aero_loss_weight": 0.12, "max_droop_deg": 0.0, "vertex_noise": False, "stages": "intact,cracked"},
    "floor_damage_L": {"zone": "floor_l", "detachable": False, "aero_loss_weight": 0.15, "max_droop_deg": 0.0, "vertex_noise": False, "stages": "intact,cracked"},
    "floor_damage_R": {"zone": "floor_r", "detachable": False, "aero_loss_weight": 0.15, "max_droop_deg": 0.0, "vertex_noise": False, "stages": "intact,cracked"},
    "suspension_arm_FL": {"zone": "susp_fl", "detachable": False, "aero_loss_weight": 0.10, "max_droop_deg": 5.0, "vertex_noise": False, "stages": "intact,cracked"},
    "suspension_arm_FR": {"zone": "susp_fr", "detachable": False, "aero_loss_weight": 0.10, "max_droop_deg": 5.0, "vertex_noise": False, "stages": "intact,cracked"},
    "suspension_arm_RL": {"zone": "susp_rl", "detachable": False, "aero_loss_weight": 0.10, "max_droop_deg": 5.0, "vertex_noise": False, "stages": "intact,cracked"},
    "suspension_arm_RR": {"zone": "susp_rr", "detachable": False, "aero_loss_weight": 0.10, "max_droop_deg": 5.0, "vertex_noise": False, "stages": "intact,cracked"},
}


def tag_damage_zones(root: bpy.types.Object) -> None:
    for obj in [root] + list(root.children_recursive):
        cfg = DAMAGE_ZONES.get(obj.name)
        if cfg:
            obj["damage_zone"] = cfg["zone"]
            obj["detachable"] = cfg["detachable"]
            obj["aero_loss_weight"] = cfg["aero_loss_weight"]
            obj["max_droop_deg"] = cfg["max_droop_deg"]
            obj["vertex_noise"] = cfg["vertex_noise"]
            obj["damage_stages"] = cfg["stages"]
