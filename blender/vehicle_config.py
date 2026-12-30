"""Specifications for the 1:1 scale Motorsport Vehicle Collection.

Coordinate convention (exported glTF 2.0, Y-up):
  +X = forward, -X = rear, +Y = up, +Z = left, -Z = right, Y = 0.000 ground.
In Blender (Z-up before export_yup=True):
  +X = forward, -X = rear, +Z = up, -Y = left, +Y = right, Z = 0.000 ground.

All liveries and geometry profiles are original motorsport-inspired designs
with no protected trademarks, team logos, or copyrighted sponsor artwork.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Dict, List, Tuple


RGBA = Tuple[float, float, float, float]


@dataclass(frozen=True)
class F1CarSpec:
    id: str
    display_name: str
    team_label: str
    number: str
    category: str = "f1"
    year: int = 2025
    # Real-world 2025 FIA-constrained dimensions (meters)
    length: float = 5.63
    width: float = 2.00
    height: float = 0.96
    wheelbase: float = 3.60
    front_track: float = 1.62
    rear_track: float = 1.56
    front_overhang: float = 1.21
    rear_overhang: float = 0.82
    wheel_radius: float = 0.360
    front_tire_width: float = 0.305
    rear_tire_width: float = 0.405
    ride_height_front: float = 0.032
    ride_height_rear: float = 0.058
    # Individual chassis silhouette & aerodynamic differentiation
    nose_style: str = "sleek_narrow"       # sleek_narrow | flat_wide | tapered_spoon | droopy_rounded | chisel
    nose_width: float = 0.24
    nose_tip_z: float = 0.165
    front_wing_elements: int = 4
    sidepod_style: str = "deep_undercut"   # deep_undercut | wide_downwash | sculpted_inwash | cannon_shelf | waterside | compact_taper | high_shoulder | boxy_ramp
    sidepod_inlet_style: str = "overbite"  # overbite | horizontal_slot | vertical_p | shark_mouth | triangular | narrow_mail
    sidepod_width: float = 0.64
    sidepod_shoulder_z: float = 0.56
    undercut_depth: float = 0.18
    waterside_depth: float = 0.04
    engine_cover_style: str = "cannon_roll"  # cannon_roll | sleek_blade | tapered_gull | wide_shelf | stepped_spine
    airbox_shape: str = "triangular"       # triangular | oval_tall | rounded_arch | pentagonal | wide_d
    shark_fin_height: float = 0.17
    front_suspension: str = "pullrod"      # pullrod | pushrod
    rear_suspension: str = "pushrod"       # pullrod | pushrod
    rear_wing_style: str = "swan_single"   # swan_single | swan_twin | curved_spoon | high_downforce
    beam_wing_elements: int = 2
    halo_fin: bool = True
    cooling_gills: int = 7
    rim_spokes: int = 10
    wheel_cover_style: str = "aero_ring"   # aero_ring | carbon_vent | turbine_lines | twin_band
    # Original motorsport-inspired livery palette (linear-friendly sRGB tuples)
    primary_color: RGBA = (0.94, 0.37, 0.04, 1.0)
    secondary_color: RGBA = (0.04, 0.045, 0.055, 1.0)
    accent_color: RGBA = (0.14, 0.62, 0.92, 1.0)
    stripe_color: RGBA = (0.96, 0.96, 0.97, 1.0)
    helmet_color: RGBA = (0.96, 0.80, 0.12, 1.0)
    tire_compound_color: RGBA = (0.90, 0.12, 0.12, 1.0)  # soft red ring by default
    metallic_paint: float = 0.25
    paint_roughness: float = 0.18
    livery_pattern: str = "diagonal_block"  # diagonal_block | classic_stripe | chevron_split | swept_wing | twin_band | tricolor | vertical_split | bull_wedge | arrow_fade | halo_panel
    # Performance metadata for Three.js UI & physics binding
    top_speed_kmh: float = 342.0
    downforce_rating: float = 9.4
    mass_kg: float = 800.0
    extra: Dict[str, str] = field(default_factory=dict)


@dataclass(frozen=True)
class GTCarSpec:
    id: str
    display_name: str
    team_label: str
    number: str
    category: str = "gt"
    spec_class: str = "GT3"                 # GT3 | GT4 | CUP
    year: int = 2025
    length: float = 4.68
    width: float = 2.04
    height: float = 1.24
    wheelbase: float = 2.68
    front_track: float = 1.72
    rear_track: float = 1.70
    wheel_radius: float = 0.345
    front_tire_width: float = 0.305
    rear_tire_width: float = 0.335
    ride_height: float = 0.068
    layout: str = "front_engine"            # front_engine | mid_engine | rear_engine
    wing_style: str = "swan_neck"           # swan_neck | upright | gt4_compact | ducktail_wing
    canards: int = 2                        # 0, 1, or 2 diveplane pairs
    roof_scoop: bool = False
    rim_spokes: int = 10
    front_suspension: str = "pushrod"
    rear_suspension: str = "pushrod"
    primary_color: RGBA = (0.76, 0.04, 0.05, 1.0)
    secondary_color: RGBA = (0.04, 0.045, 0.052, 1.0)
    accent_color: RGBA = (0.96, 0.96, 0.97, 1.0)
    stripe_color: RGBA = (0.96, 0.78, 0.08, 1.0)
    helmet_color: RGBA = (0.95, 0.95, 0.97, 1.0)
    tire_compound_color: RGBA = (0.92, 0.14, 0.14, 1.0)
    metallic_paint: float = 0.42
    paint_roughness: float = 0.16
    livery_pattern: str = "classic_stripe"
    top_speed_kmh: float = 296.0
    downforce_rating: float = 7.8
    mass_kg: float = 1280.0


@dataclass(frozen=True)
class RallyCarSpec:
    id: str
    display_name: str
    team_label: str
    number: str
    category: str = "rally"
    spec_class: str = "Rally1"              # Rally1 | Rally2 | Rally3 | Rally4 | Historic
    year: int = 2025
    length: float = 4.22
    width: float = 1.87
    height: float = 1.44
    wheelbase: float = 2.63
    front_track: float = 1.62
    rear_track: float = 1.62
    wheel_radius: float = 0.325
    front_tire_width: float = 0.235
    rear_tire_width: float = 0.235
    ride_height: float = 0.165
    body_style: str = "hatchback_modern"    # hatchback_modern | crossover_rally1 | sedan_box | wedge_classic
    wing_style: str = "wrc_box"             # wrc_box | wrc_biplane | whale_tail | rally2_arch | wedge_lip
    roof_scoop: bool = True
    aux_lights: bool = True
    mud_flaps: bool = True
    rim_spokes: int = 8
    surface_tire: str = "gravel"            # gravel | tarmac | snow
    front_suspension: str = "pushrod"
    rear_suspension: str = "pushrod"
    primary_color: RGBA = (0.94, 0.95, 0.96, 1.0)
    secondary_color: RGBA = (0.04, 0.042, 0.048, 1.0)
    accent_color: RGBA = (0.90, 0.08, 0.10, 1.0)
    stripe_color: RGBA = (0.96, 0.80, 0.08, 1.0)
    helmet_color: RGBA = (0.96, 0.96, 0.97, 1.0)
    tire_compound_color: RGBA = (0.86, 0.72, 0.42, 1.0)
    metallic_paint: float = 0.22
    paint_roughness: float = 0.20
    livery_pattern: str = "diagonal_block"
    top_speed_kmh: float = 205.0
    downforce_rating: float = 5.4
    mass_kg: float = 1190.0


@dataclass(frozen=True)
class NascarCarSpec:
    id: str
    display_name: str
    team_label: str
    number: str
    category: str = "nascar"
    spec_class: str = "NASCAR"
    year: int = 2026
    length: float = 4.912
    width: float = 1.996
    height: float = 1.280
    wheelbase: float = 2.794
    front_track: float = 1.720
    rear_track: float = 1.720
    wheel_radius: float = 0.355
    front_tire_width: float = 0.305
    rear_tire_width: float = 0.305
    ride_height: float = 0.080
    body_style: str = "coupe"               # coupe | truck
    oem: str = "chevy"                      # chevy | ford | toyota | ford_truck
    spoiler_preset: str = "intermediate"    # short_track | intermediate | superspeedway
    sponsor_label: str = ""
    rim_spokes: int = 5
    front_suspension: str = "pushrod"
    rear_suspension: str = "pushrod"
    primary_color: RGBA = (0.05, 0.22, 0.68, 1.0)
    secondary_color: RGBA = (0.04, 0.05, 0.07, 1.0)
    accent_color: RGBA = (0.95, 0.96, 0.98, 1.0)
    stripe_color: RGBA = (0.94, 0.14, 0.14, 1.0)
    helmet_color: RGBA = (0.96, 0.80, 0.12, 1.0)
    tire_compound_color: RGBA = (0.98, 0.82, 0.06, 1.0)
    metallic_paint: float = 0.35
    paint_roughness: float = 0.16
    livery_pattern: str = "chevron_split"
    top_speed_kmh: float = 322.0
    downforce_rating: float = 4.8
    mass_kg: float = 1542.0


@dataclass(frozen=True)
class OpenWheelCarSpec:
    id: str
    display_name: str
    team_label: str
    number: str
    category: str = "open_wheel"
    spec_class: str = "F2"                  # F2 | F3 | IndyCar | Formula E
    year: int = 2025
    length: float = 5.12
    width: float = 1.90
    height: float = 1.05
    wheelbase: float = 3.00
    front_track: float = 1.56
    rear_track: float = 1.52
    wheel_radius: float = 0.340
    front_tire_width: float = 0.265
    rear_tire_width: float = 0.365
    ride_height: float = 0.040
    body_style: str = "formula_halo"        # formula_halo | indycar_aeroscreen | formula_e_wedge
    aeroscreen: bool = False
    fendered_open_wheel: bool = False
    rim_spokes: int = 10
    front_suspension: str = "pushrod"
    rear_suspension: str = "pushrod"
    primary_color: RGBA = (0.84, 0.06, 0.08, 1.0)
    secondary_color: RGBA = (0.96, 0.96, 0.98, 1.0)
    accent_color: RGBA = (0.06, 0.56, 0.24, 1.0)
    stripe_color: RGBA = (0.06, 0.06, 0.08, 1.0)
    helmet_color: RGBA = (0.96, 0.96, 0.98, 1.0)
    tire_compound_color: RGBA = (0.92, 0.14, 0.14, 1.0)
    metallic_paint: float = 0.26
    paint_roughness: float = 0.17
    livery_pattern: str = "vertical_split"
    top_speed_kmh: float = 335.0
    downforce_rating: float = 8.4
    mass_kg: float = 795.0


@dataclass(frozen=True)
class TouringCarSpec:
    id: str
    display_name: str
    team_label: str
    number: str
    category: str = "touring"
    spec_class: str = "TCR"                 # TCR | Supercars
    year: int = 2025
    length: float = 4.65
    width: float = 1.96
    height: float = 1.38
    wheelbase: float = 2.72
    front_track: float = 1.72
    rear_track: float = 1.70
    wheel_radius: float = 0.335
    front_tire_width: float = 0.275
    rear_tire_width: float = 0.275
    ride_height: float = 0.084
    body_style: str = "tcr_hatch"           # tcr_hatch | tcr_sedan | supercar_coupe
    rim_spokes: int = 10
    front_suspension: str = "pushrod"
    rear_suspension: str = "pushrod"
    primary_color: RGBA = (0.96, 0.96, 0.97, 1.0)
    secondary_color: RGBA = (0.84, 0.06, 0.08, 1.0)
    accent_color: RGBA = (0.05, 0.06, 0.08, 1.0)
    stripe_color: RGBA = (0.84, 0.06, 0.08, 1.0)
    helmet_color: RGBA = (0.84, 0.06, 0.08, 1.0)
    tire_compound_color: RGBA = (0.94, 0.95, 0.97, 1.0)
    metallic_paint: float = 0.22
    paint_roughness: float = 0.17
    livery_pattern: str = "diagonal_block"
    top_speed_kmh: float = 260.0
    downforce_rating: float = 5.8
    mass_kg: float = 1265.0


# Phase 2: 20 Real-World GT3 / GT4 / Cup Specifications (1:1 meters, original liveries)
# The vehicles themselves live in specs/<category>.json. A field left out of an
# entry takes the dataclass default above; an unknown field is an error.
SPEC_DIR = Path(__file__).resolve().parent / "specs"
_CLASSES = {
    "f1": F1CarSpec,
    "gt": GTCarSpec,
    "endurance": GTCarSpec,
    "rally": RallyCarSpec,
    "nascar": NascarCarSpec,
    "open_wheel": OpenWheelCarSpec,
    "touring": TouringCarSpec,
}
# Also the order categories are built in within a phase.
_CATEGORIES = ("f1", "gt", "endurance", "rally", "nascar", "open_wheel", "touring")


def _load_phases() -> Dict[int, list]:
    phases: Dict[int, list] = {1: [], 2: [], 3: [], 4: [], 5: []}
    for category in _CATEGORIES:
        data = json.loads((SPEC_DIR / f"{category}.json").read_text(encoding="utf-8"))
        for entry in data["vehicles"]:
            fields = {k: tuple(v) if k.endswith("_color") else v for k, v in entry.items()}
            phase = fields.pop("phase")
            if fields.get("category") != category:
                raise ValueError(f"{fields.get('id')}: category does not match specs/{category}.json")
            phases[phase].append(_CLASSES[category](**fields))
    return phases


_PHASES = _load_phases()
PHASE_1_F1_SPECS: List[F1CarSpec] = _PHASES[1]
PHASE_2_GT_SPECS: List[GTCarSpec] = _PHASES[2]
PHASE_3_RALLY_SPECS: List[RallyCarSpec] = _PHASES[3]
PHASE_4_EXPANSION_SPECS: List[GTCarSpec | RallyCarSpec] = _PHASES[4]
PHASE_5_EXPANSION_SPECS: List[GTCarSpec | NascarCarSpec | OpenWheelCarSpec | TouringCarSpec] = _PHASES[5]

VehicleSpec = F1CarSpec | GTCarSpec | RallyCarSpec | NascarCarSpec | OpenWheelCarSpec | TouringCarSpec


def get_spec_by_id(car_id: str) -> VehicleSpec:
    for pool in (
        PHASE_1_F1_SPECS,
        PHASE_2_GT_SPECS,
        PHASE_3_RALLY_SPECS,
        PHASE_4_EXPANSION_SPECS,
        PHASE_5_EXPANSION_SPECS,
    ):
        for spec in pool:
            if spec.id == car_id:
                return spec
    raise ValueError(f"Unknown vehicle id: {car_id!r}")


def all_phase1_ids() -> List[str]:
    return [s.id for s in PHASE_1_F1_SPECS]


def all_phase2_ids() -> List[str]:
    return [s.id for s in PHASE_2_GT_SPECS]


def all_phase3_ids() -> List[str]:
    return [s.id for s in PHASE_3_RALLY_SPECS]


def all_phase4_ids() -> List[str]:
    return [s.id for s in PHASE_4_EXPANSION_SPECS]


def all_phase5_ids() -> List[str]:
    return [s.id for s in PHASE_5_EXPANSION_SPECS]


def all_vehicle_ids() -> List[str]:
    return all_phase1_ids() + all_phase2_ids() + all_phase3_ids() + all_phase4_ids() + all_phase5_ids()
