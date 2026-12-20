"""Specifications for the 1:1 scale Motorsport Vehicle Collection.

Coordinate convention (exported glTF 2.0, Y-up):
  +X = forward, -X = rear, +Y = up, +Z = left, -Z = right, Y = 0.000 ground.
In Blender (Z-up before export_yup=True):
  +X = forward, -X = rear, +Z = up, -Y = left, +Y = right, Z = 0.000 ground.

All liveries and geometry profiles are original motorsport-inspired designs
with no protected trademarks, team logos, or copyrighted sponsor artwork.
"""

from __future__ import annotations

from dataclasses import dataclass, field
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


PHASE_1_F1_SPECS: List[F1CarSpec] = [
    F1CarSpec(
        id="mclaren_mcl39",
        display_name="MCL39",
        team_label="Papaya Works Racing",
        number="4",
        length=5.62,
        width=2.00,
        height=0.955,
        wheelbase=3.600,
        front_track=1.622,
        rear_track=1.560,
        front_overhang=1.20,
        rear_overhang=0.82,
        nose_style="tapered_spoon",
        nose_width=0.225,
        nose_tip_z=0.160,
        front_wing_elements=4,
        sidepod_style="deep_undercut",
        sidepod_inlet_style="shark_mouth",
        sidepod_width=0.650,
        sidepod_shoulder_z=0.565,
        undercut_depth=0.21,
        waterside_depth=0.055,
        engine_cover_style="cannon_roll",
        airbox_shape="triangular",
        shark_fin_height=0.175,
        front_suspension="pullrod",
        rear_suspension="pushrod",
        rear_wing_style="curved_spoon",
        beam_wing_elements=2,
        cooling_gills=8,
        rim_spokes=12,
        wheel_cover_style="aero_ring",
        primary_color=(0.98, 0.34, 0.02, 1.0),    # papaya orange
        secondary_color=(0.035, 0.038, 0.044, 1.0),  # exposed carbon
        accent_color=(0.08, 0.58, 0.90, 1.0),      # electric cyan accent
        stripe_color=(0.98, 0.55, 0.06, 1.0),
        helmet_color=(0.86, 0.95, 0.12, 1.0),
        tire_compound_color=(0.92, 0.12, 0.12, 1.0),
        metallic_paint=0.12,
        paint_roughness=0.20,
        livery_pattern="diagonal_block",
        top_speed_kmh=344.0,
        downforce_rating=9.6,
    ),
    F1CarSpec(
        id="ferrari_sf25",
        display_name="SF-25",
        team_label="Scuderia Modena",
        number="16",
        length=5.64,
        width=2.00,
        height=0.960,
        wheelbase=3.600,
        front_track=1.618,
        rear_track=1.558,
        front_overhang=1.22,
        rear_overhang=0.82,
        nose_style="sleek_narrow",
        nose_width=0.215,
        nose_tip_z=0.168,
        front_wing_elements=4,
        sidepod_style="waterside",
        sidepod_inlet_style="overbite",
        sidepod_width=0.665,
        sidepod_shoulder_z=0.575,
        undercut_depth=0.17,
        waterside_depth=0.075,
        engine_cover_style="tapered_gull",
        airbox_shape="triangular",
        shark_fin_height=0.165,
        front_suspension="pullrod",
        rear_suspension="pullrod",
        rear_wing_style="swan_single",
        beam_wing_elements=2,
        cooling_gills=9,
        rim_spokes=10,
        wheel_cover_style="carbon_vent",
        primary_color=(0.76, 0.035, 0.045, 1.0),   # rosso corsa-inspired
        secondary_color=(0.045, 0.045, 0.052, 1.0),
        accent_color=(0.97, 0.97, 0.98, 1.0),      # crisp white flash
        stripe_color=(0.96, 0.80, 0.08, 1.0),      # heritage yellow pinstripe
        helmet_color=(0.90, 0.10, 0.10, 1.0),
        tire_compound_color=(0.95, 0.78, 0.08, 1.0),  # medium yellow
        metallic_paint=0.20,
        paint_roughness=0.16,
        livery_pattern="classic_stripe",
        top_speed_kmh=345.0,
        downforce_rating=9.4,
    ),
    F1CarSpec(
        id="redbull_rb21",
        display_name="RB21",
        team_label="Milton Keynes Energy",
        number="1",
        length=5.61,
        width=2.00,
        height=0.952,
        wheelbase=3.595,
        front_track=1.624,
        rear_track=1.556,
        front_overhang=1.195,
        rear_overhang=0.82,
        nose_style="chisel",
        nose_width=0.235,
        nose_tip_z=0.155,
        front_wing_elements=4,
        sidepod_style="high_shoulder",
        sidepod_inlet_style="vertical_p",
        sidepod_width=0.635,
        sidepod_shoulder_z=0.590,
        undercut_depth=0.23,
        waterside_depth=0.050,
        engine_cover_style="wide_shelf",
        airbox_shape="oval_tall",
        shark_fin_height=0.185,
        front_suspension="pullrod",
        rear_suspension="pushrod",
        rear_wing_style="curved_spoon",
        beam_wing_elements=2,
        cooling_gills=6,
        rim_spokes=10,
        wheel_cover_style="twin_band",
        primary_color=(0.04, 0.06, 0.16, 1.0),     # deep matte navy
        secondary_color=(0.025, 0.032, 0.075, 1.0),
        accent_color=(0.90, 0.08, 0.12, 1.0),      # crimson stripe
        stripe_color=(0.98, 0.78, 0.06, 1.0),      # racing gold/yellow nose
        helmet_color=(0.95, 0.95, 0.97, 1.0),
        tire_compound_color=(0.92, 0.12, 0.12, 1.0),
        metallic_paint=0.10,
        paint_roughness=0.28,  # satin matte
        livery_pattern="bull_wedge",
        top_speed_kmh=346.0,
        downforce_rating=9.5,
    ),
    F1CarSpec(
        id="mercedes_w16",
        display_name="W16",
        team_label="Brackley Silver",
        number="63",
        length=5.65,
        width=2.00,
        height=0.958,
        wheelbase=3.600,
        front_track=1.620,
        rear_track=1.564,
        front_overhang=1.22,
        rear_overhang=0.83,
        nose_style="flat_wide",
        nose_width=0.260,
        nose_tip_z=0.162,
        front_wing_elements=4,
        sidepod_style="compact_taper",
        sidepod_inlet_style="horizontal_slot",
        sidepod_width=0.618,
        sidepod_shoulder_z=0.548,
        undercut_depth=0.19,
        waterside_depth=0.060,
        engine_cover_style="sleek_blade",
        airbox_shape="rounded_arch",
        shark_fin_height=0.160,
        front_suspension="pushrod",
        rear_suspension="pushrod",
        rear_wing_style="swan_twin",
        beam_wing_elements=2,
        cooling_gills=8,
        rim_spokes=14,
        wheel_cover_style="turbine_lines",
        primary_color=(0.68, 0.72, 0.76, 1.0),     # brushed silver
        secondary_color=(0.032, 0.036, 0.042, 1.0),  # obsidian carbon
        accent_color=(0.02, 0.78, 0.72, 1.0),      # electric teal
        stripe_color=(0.88, 0.90, 0.92, 1.0),
        helmet_color=(0.06, 0.80, 0.78, 1.0),
        tire_compound_color=(0.95, 0.78, 0.08, 1.0),
        metallic_paint=0.82,
        paint_roughness=0.15,
        livery_pattern="arrow_fade",
        top_speed_kmh=343.0,
        downforce_rating=9.2,
    ),
    F1CarSpec(
        id="aston_martin_amr25",
        display_name="AMR25",
        team_label="Silverstone Green",
        number="14",
        length=5.63,
        width=2.00,
        height=0.962,
        wheelbase=3.600,
        front_track=1.622,
        rear_track=1.560,
        front_overhang=1.21,
        rear_overhang=0.82,
        nose_style="droopy_rounded",
        nose_width=0.238,
        nose_tip_z=0.158,
        front_wing_elements=4,
        sidepod_style="waterside",
        sidepod_inlet_style="overbite",
        sidepod_width=0.672,
        sidepod_shoulder_z=0.580,
        undercut_depth=0.20,
        waterside_depth=0.090,
        engine_cover_style="cannon_roll",
        airbox_shape="pentagonal",
        shark_fin_height=0.180,
        front_suspension="pushrod",
        rear_suspension="pushrod",
        rear_wing_style="high_downforce",
        beam_wing_elements=2,
        cooling_gills=10,
        rim_spokes=10,
        wheel_cover_style="aero_ring",
        primary_color=(0.025, 0.24, 0.19, 1.0),    # British racing green
        secondary_color=(0.03, 0.04, 0.038, 1.0),
        accent_color=(0.70, 0.96, 0.10, 1.0),      # lime pinstripe
        stripe_color=(0.94, 0.96, 0.94, 1.0),
        helmet_color=(0.12, 0.56, 0.92, 1.0),
        tire_compound_color=(0.92, 0.12, 0.12, 1.0),
        metallic_paint=0.62,
        paint_roughness=0.17,
        livery_pattern="swept_wing",
        top_speed_kmh=338.0,
        downforce_rating=9.0,
    ),
    F1CarSpec(
        id="alpine_a525",
        display_name="A525",
        team_label="Enstone Tricolor",
        number="10",
        length=5.62,
        width=2.00,
        height=0.966,
        wheelbase=3.595,
        front_track=1.618,
        rear_track=1.558,
        front_overhang=1.205,
        rear_overhang=0.82,
        nose_style="flat_wide",
        nose_width=0.255,
        nose_tip_z=0.170,
        front_wing_elements=4,
        sidepod_style="wide_downwash",
        sidepod_inlet_style="triangular",
        sidepod_width=0.652,
        sidepod_shoulder_z=0.560,
        undercut_depth=0.16,
        waterside_depth=0.045,
        engine_cover_style="stepped_spine",
        airbox_shape="wide_d",
        shark_fin_height=0.190,
        front_suspension="pushrod",
        rear_suspension="pushrod",
        rear_wing_style="swan_single",
        beam_wing_elements=2,
        cooling_gills=7,
        rim_spokes=8,
        wheel_cover_style="twin_band",
        primary_color=(0.06, 0.30, 0.82, 1.0),     # metallic alpine blue
        secondary_color=(0.038, 0.042, 0.052, 1.0),
        accent_color=(0.94, 0.24, 0.56, 1.0),      # vivid rose pink
        stripe_color=(0.96, 0.96, 0.98, 1.0),
        helmet_color=(0.95, 0.32, 0.62, 1.0),
        tire_compound_color=(0.92, 0.92, 0.94, 1.0),  # hard white
        metallic_paint=0.55,
        paint_roughness=0.18,
        livery_pattern="tricolor",
        top_speed_kmh=340.0,
        downforce_rating=8.8,
    ),
    F1CarSpec(
        id="haas_vf25",
        display_name="VF-25",
        team_label="Kannapolis Motorsport",
        number="31",
        length=5.61,
        width=2.00,
        height=0.958,
        wheelbase=3.598,
        front_track=1.620,
        rear_track=1.558,
        front_overhang=1.202,
        rear_overhang=0.81,
        nose_style="sleek_narrow",
        nose_width=0.228,
        nose_tip_z=0.165,
        front_wing_elements=4,
        sidepod_style="sculpted_inwash",
        sidepod_inlet_style="horizontal_slot",
        sidepod_width=0.648,
        sidepod_shoulder_z=0.562,
        undercut_depth=0.18,
        waterside_depth=0.055,
        engine_cover_style="tapered_gull",
        airbox_shape="triangular",
        shark_fin_height=0.170,
        front_suspension="pushrod",
        rear_suspension="pullrod",
        rear_wing_style="swan_twin",
        beam_wing_elements=2,
        cooling_gills=8,
        rim_spokes=10,
        wheel_cover_style="carbon_vent",
        primary_color=(0.93, 0.94, 0.95, 1.0),     # crisp white
        secondary_color=(0.04, 0.042, 0.048, 1.0),  # dark slate carbon
        accent_color=(0.86, 0.09, 0.12, 1.0),      # red trim
        stripe_color=(0.14, 0.15, 0.17, 1.0),
        helmet_color=(0.92, 0.14, 0.16, 1.0),
        tire_compound_color=(0.95, 0.78, 0.08, 1.0),
        metallic_paint=0.15,
        paint_roughness=0.17,
        livery_pattern="vertical_split",
        top_speed_kmh=341.0,
        downforce_rating=8.7,
    ),
    F1CarSpec(
        id="racing_bulls_vcarb02",
        display_name="VCARB 02",
        team_label="Faenza Junior Squad",
        number="22",
        length=5.60,
        width=2.00,
        height=0.955,
        wheelbase=3.595,
        front_track=1.622,
        rear_track=1.560,
        front_overhang=1.195,
        rear_overhang=0.81,
        nose_style="chisel",
        nose_width=0.230,
        nose_tip_z=0.160,
        front_wing_elements=4,
        sidepod_style="high_shoulder",
        sidepod_inlet_style="narrow_mail",
        sidepod_width=0.630,
        sidepod_shoulder_z=0.582,
        undercut_depth=0.22,
        waterside_depth=0.048,
        engine_cover_style="cannon_roll",
        airbox_shape="oval_tall",
        shark_fin_height=0.175,
        front_suspension="pullrod",
        rear_suspension="pushrod",
        rear_wing_style="curved_spoon",
        beam_wing_elements=2,
        cooling_gills=7,
        rim_spokes=12,
        wheel_cover_style="aero_ring",
        primary_color=(0.95, 0.96, 0.98, 1.0),     # pearl white
        secondary_color=(0.05, 0.14, 0.42, 1.0),   # cobalt navy
        accent_color=(0.90, 0.12, 0.18, 1.0),      # red accent
        stripe_color=(0.14, 0.45, 0.94, 1.0),      # racing blue
        helmet_color=(0.98, 0.98, 0.99, 1.0),
        tire_compound_color=(0.92, 0.12, 0.12, 1.0),
        metallic_paint=0.35,
        paint_roughness=0.15,
        livery_pattern="twin_band",
        top_speed_kmh=341.0,
        downforce_rating=8.9,
    ),
    F1CarSpec(
        id="williams_fw47",
        display_name="FW47",
        team_label="Grove Heritage",
        number="23",
        length=5.64,
        width=2.00,
        height=0.960,
        wheelbase=3.600,
        front_track=1.620,
        rear_track=1.562,
        front_overhang=1.22,
        rear_overhang=0.82,
        nose_style="droopy_rounded",
        nose_width=0.242,
        nose_tip_z=0.164,
        front_wing_elements=4,
        sidepod_style="wide_downwash",
        sidepod_inlet_style="shark_mouth",
        sidepod_width=0.658,
        sidepod_shoulder_z=0.558,
        undercut_depth=0.175,
        waterside_depth=0.040,
        engine_cover_style="sleek_blade",
        airbox_shape="rounded_arch",
        shark_fin_height=0.168,
        front_suspension="pushrod",
        rear_suspension="pushrod",
        rear_wing_style="swan_single",
        beam_wing_elements=2,
        cooling_gills=6,
        rim_spokes=10,
        wheel_cover_style="turbine_lines",
        primary_color=(0.04, 0.16, 0.56, 1.0),     # royal heritage blue
        secondary_color=(0.02, 0.05, 0.18, 1.0),   # midnight navy
        accent_color=(0.14, 0.72, 0.98, 1.0),      # sky cyan
        stripe_color=(0.94, 0.96, 0.98, 1.0),
        helmet_color=(0.08, 0.36, 0.92, 1.0),
        tire_compound_color=(0.92, 0.92, 0.94, 1.0),
        metallic_paint=0.45,
        paint_roughness=0.16,
        livery_pattern="chevron_split",
        top_speed_kmh=345.0,
        downforce_rating=8.6,
    ),
    F1CarSpec(
        id="sauber_c45",
        display_name="C45",
        team_label="Hinwil Carbon Works",
        number="27",
        length=5.63,
        width=2.00,
        height=0.957,
        wheelbase=3.600,
        front_track=1.622,
        rear_track=1.560,
        front_overhang=1.21,
        rear_overhang=0.82,
        nose_style="tapered_spoon",
        nose_width=0.220,
        nose_tip_z=0.162,
        front_wing_elements=4,
        sidepod_style="boxy_ramp",
        sidepod_inlet_style="triangular",
        sidepod_width=0.660,
        sidepod_shoulder_z=0.566,
        undercut_depth=0.185,
        waterside_depth=0.062,
        engine_cover_style="stepped_spine",
        airbox_shape="pentagonal",
        shark_fin_height=0.172,
        front_suspension="pullrod",
        rear_suspension="pushrod",
        rear_wing_style="high_downforce",
        beam_wing_elements=2,
        cooling_gills=9,
        rim_spokes=12,
        wheel_cover_style="carbon_vent",
        primary_color=(0.04, 0.92, 0.24, 1.0),     # neon signal green
        secondary_color=(0.025, 0.028, 0.032, 1.0),  # matte stealth carbon
        accent_color=(0.18, 0.98, 0.42, 1.0),
        stripe_color=(0.08, 0.10, 0.12, 1.0),
        helmet_color=(0.10, 0.92, 0.28, 1.0),
        tire_compound_color=(0.95, 0.78, 0.08, 1.0),
        metallic_paint=0.18,
        paint_roughness=0.22,
        livery_pattern="halo_panel",
        top_speed_kmh=337.0,
        downforce_rating=8.5,
    ),
]

# Future phase category stubs (Phase 2 GT & Phase 3 Rally) — kept minimal and honest
PLANNED_GT_STUBS: List[str] = [
    "mercedes_amg_gt3",
    "porsche_911_gt3r",
    "ferrari_296_gt3",
    "lamborghini_huracan_gt3",
    "bmw_m4_gt3",
]

PLANNED_RALLY_STUBS: List[str] = [
    "toyota_gr_yaris_rally1",
    "hyundai_i20_rally1",
    "ford_puma_rally1",
    "subaru_impreza_wrc",
    "mitsubishi_lancer_evo",
]


def get_spec_by_id(car_id: str) -> F1CarSpec:
    for spec in PHASE_1_F1_SPECS:
        if spec.id == car_id:
            return spec
    raise ValueError(f"Unknown vehicle id: {car_id!r}. Available Phase 1: {[s.id for s in PHASE_1_F1_SPECS]}")


def all_phase1_ids() -> List[str]:
    return [s.id for s in PHASE_1_F1_SPECS]
