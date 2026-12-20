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


# Phase 2: 20 Real-World GT3 / GT4 / Cup Specifications (1:1 meters, original liveries)
PHASE_2_GT_SPECS: List[GTCarSpec] = [
    GTCarSpec("mercedes_amg_gt3", "AMG GT3 EVO", "Affalterbach Works", "48", "gt", "GT3", 2025, 4.74, 2.05, 1.24, 2.625, 1.72, 1.70, 0.345, 0.305, 0.330, 0.068, "front_engine", "swan_neck", 2, False, 10, primary_color=(0.68, 0.71, 0.75, 1.0), secondary_color=(0.04, 0.045, 0.05, 1.0), accent_color=(0.02, 0.80, 0.72, 1.0), stripe_color=(0.94, 0.96, 0.98, 1.0), metallic_paint=0.80, livery_pattern="arrow_fade", top_speed_kmh=292, downforce_rating=8.0, mass_kg=1285),
    GTCarSpec("porsche_911_gt3r", "911 GT3 R", "Weissach Motorsport", "911", "gt", "GT3", 2025, 4.62, 2.05, 1.26, 2.507, 1.71, 1.73, 0.345, 0.300, 0.335, 0.070, "rear_engine", "swan_neck", 2, False, 10, primary_color=(0.95, 0.95, 0.96, 1.0), secondary_color=(0.04, 0.045, 0.052, 1.0), accent_color=(0.86, 0.08, 0.12, 1.0), stripe_color=(0.95, 0.76, 0.06, 1.0), metallic_paint=0.18, livery_pattern="classic_stripe", top_speed_kmh=295, downforce_rating=8.1, mass_kg=1250),
    GTCarSpec("ferrari_296_gt3", "296 GT3", "Maranello GT Corse", "51", "gt", "GT3", 2025, 4.565, 2.05, 1.19, 2.660, 1.72, 1.70, 0.342, 0.305, 0.330, 0.064, "mid_engine", "swan_neck", 2, True, 10, primary_color=(0.78, 0.04, 0.05, 1.0), secondary_color=(0.038, 0.04, 0.046, 1.0), accent_color=(0.96, 0.80, 0.08, 1.0), stripe_color=(0.96, 0.96, 0.97, 1.0), metallic_paint=0.28, livery_pattern="classic_stripe", top_speed_kmh=299, downforce_rating=8.2, mass_kg=1250),
    GTCarSpec("lamborghini_huracan_gt3", "Huracán GT3 EVO2", "Sant'Agata Squadra", "63", "gt", "GT3", 2025, 4.55, 2.05, 1.18, 2.620, 1.73, 1.71, 0.342, 0.305, 0.330, 0.062, "mid_engine", "upright", 2, True, 12, primary_color=(0.30, 0.82, 0.08, 1.0), secondary_color=(0.032, 0.035, 0.04, 1.0), accent_color=(0.96, 0.96, 0.97, 1.0), stripe_color=(0.08, 0.09, 0.11, 1.0), metallic_paint=0.58, livery_pattern="chevron_split", top_speed_kmh=296, downforce_rating=8.1, mass_kg=1230),
    GTCarSpec("bmw_m4_gt3", "M4 GT3 EVO", "Munich Factory GT", "46", "gt", "GT3", 2025, 5.02, 2.04, 1.31, 2.917, 1.71, 1.71, 0.350, 0.305, 0.330, 0.074, "front_engine", "swan_neck", 2, False, 10, primary_color=(0.95, 0.96, 0.98, 1.0), secondary_color=(0.04, 0.10, 0.36, 1.0), accent_color=(0.12, 0.56, 0.94, 1.0), stripe_color=(0.88, 0.08, 0.12, 1.0), metallic_paint=0.35, livery_pattern="tricolor", top_speed_kmh=293, downforce_rating=7.9, mass_kg=1295),
    GTCarSpec("mclaren_720s_gt3", "720S GT3 EVO", "Woking Endurance", "59", "gt", "GT3", 2025, 4.66, 2.04, 1.19, 2.670, 1.72, 1.70, 0.342, 0.305, 0.330, 0.064, "mid_engine", "upright", 2, True, 12, primary_color=(0.98, 0.35, 0.02, 1.0), secondary_color=(0.035, 0.038, 0.044, 1.0), accent_color=(0.08, 0.62, 0.94, 1.0), stripe_color=(0.98, 0.55, 0.06, 1.0), metallic_paint=0.22, livery_pattern="diagonal_block", top_speed_kmh=298, downforce_rating=8.2, mass_kg=1240),
    GTCarSpec("aston_martin_vantage_gt3", "Vantage GT3", "Gaydon Racing", "97", "gt", "GT3", 2025, 4.55, 2.05, 1.25, 2.694, 1.72, 1.70, 0.345, 0.305, 0.330, 0.068, "front_engine", "swan_neck", 2, False, 10, primary_color=(0.03, 0.28, 0.21, 1.0), secondary_color=(0.03, 0.04, 0.038, 1.0), accent_color=(0.72, 0.96, 0.12, 1.0), stripe_color=(0.94, 0.96, 0.94, 1.0), metallic_paint=0.65, livery_pattern="swept_wing", top_speed_kmh=295, downforce_rating=7.9, mass_kg=1265),
    GTCarSpec("audi_r8_lms_gt3", "R8 LMS GT3 EVO II", "Ingolstadt Sport", "32", "gt", "GT3", 2025, 4.58, 2.00, 1.21, 2.650, 1.70, 1.69, 0.342, 0.300, 0.325, 0.064, "mid_engine", "swan_neck", 2, True, 10, primary_color=(0.74, 0.76, 0.79, 1.0), secondary_color=(0.04, 0.042, 0.048, 1.0), accent_color=(0.88, 0.08, 0.10, 1.0), stripe_color=(0.96, 0.96, 0.97, 1.0), metallic_paint=0.72, livery_pattern="vertical_split", top_speed_kmh=294, downforce_rating=8.0, mass_kg=1235),
    GTCarSpec("corvette_z06_gt3r", "Z06 GT3.R", "Detroit V8 Works", "3", "gt", "GT3", 2025, 4.72, 2.05, 1.21, 2.722, 1.72, 1.71, 0.345, 0.305, 0.335, 0.064, "mid_engine", "swan_neck", 2, True, 10, primary_color=(0.96, 0.80, 0.04, 1.0), secondary_color=(0.035, 0.038, 0.044, 1.0), accent_color=(0.14, 0.15, 0.18, 1.0), stripe_color=(0.96, 0.96, 0.97, 1.0), metallic_paint=0.25, livery_pattern="diagonal_block", top_speed_kmh=297, downforce_rating=8.1, mass_kg=1270),
    GTCarSpec("ford_mustang_gt3", "Mustang GT3", "Dearborn Blue", "64", "gt", "GT3", 2025, 4.86, 2.05, 1.32, 2.718, 1.71, 1.70, 0.350, 0.305, 0.330, 0.072, "front_engine", "upright", 2, False, 10, primary_color=(0.06, 0.24, 0.72, 1.0), secondary_color=(0.035, 0.042, 0.06, 1.0), accent_color=(0.96, 0.96, 0.98, 1.0), stripe_color=(0.92, 0.14, 0.16, 1.0), metallic_paint=0.52, livery_pattern="twin_band", top_speed_kmh=294, downforce_rating=7.7, mass_kg=1305),
    GTCarSpec("lexus_rcf_gt3", "RC F GT3", "Tahara GT Team", "14", "gt", "GT3", 2025, 4.84, 2.03, 1.27, 2.730, 1.70, 1.69, 0.348, 0.300, 0.325, 0.070, "front_engine", "upright", 1, False, 10, primary_color=(0.95, 0.95, 0.96, 1.0), secondary_color=(0.05, 0.08, 0.22, 1.0), accent_color=(0.14, 0.45, 0.94, 1.0), stripe_color=(0.90, 0.12, 0.14, 1.0), metallic_paint=0.35, livery_pattern="chevron_split", top_speed_kmh=291, downforce_rating=7.6, mass_kg=1300),
    GTCarSpec("acura_nsx_gt3", "NSX GT3 EVO22", "Ohio Precision", "93", "gt", "GT3", 2025, 4.61, 2.04, 1.20, 2.630, 1.71, 1.69, 0.342, 0.300, 0.325, 0.065, "mid_engine", "upright", 2, True, 12, primary_color=(0.86, 0.06, 0.08, 1.0), secondary_color=(0.04, 0.044, 0.05, 1.0), accent_color=(0.96, 0.96, 0.98, 1.0), stripe_color=(0.14, 0.16, 0.20, 1.0), metallic_paint=0.45, livery_pattern="vertical_split", top_speed_kmh=295, downforce_rating=7.9, mass_kg=1255),
    GTCarSpec("nissan_gtr_gt3", "GT-R NISMO GT3", "Yokohama GT", "23", "gt", "GT3", 2025, 4.82, 2.04, 1.32, 2.785, 1.71, 1.70, 0.350, 0.305, 0.330, 0.072, "front_engine", "upright", 1, False, 10, primary_color=(0.93, 0.94, 0.95, 1.0), secondary_color=(0.04, 0.042, 0.048, 1.0), accent_color=(0.90, 0.08, 0.10, 1.0), stripe_color=(0.16, 0.17, 0.19, 1.0), metallic_paint=0.25, livery_pattern="diagonal_block", top_speed_kmh=292, downforce_rating=7.6, mass_kg=1310),
    GTCarSpec("bentley_continental_gt3", "Continental GT3", "Crewe Works", "7", "gt", "GT3", 2025, 4.86, 2.05, 1.35, 2.857, 1.72, 1.71, 0.355, 0.305, 0.335, 0.074, "front_engine", "upright", 1, False, 12, primary_color=(0.03, 0.26, 0.16, 1.0), secondary_color=(0.03, 0.035, 0.038, 1.0), accent_color=(0.94, 0.96, 0.94, 1.0), stripe_color=(0.74, 0.94, 0.16, 1.0), metallic_paint=0.68, livery_pattern="classic_stripe", top_speed_kmh=293, downforce_rating=7.5, mass_kg=1315),
    GTCarSpec("honda_nsx_gt3", "NSX GT3 Spec", "Suzuka Engineering", "18", "gt", "GT3", 2025, 4.61, 2.04, 1.20, 2.630, 1.71, 1.69, 0.342, 0.300, 0.325, 0.065, "mid_engine", "upright", 2, True, 10, primary_color=(0.05, 0.22, 0.78, 1.0), secondary_color=(0.035, 0.04, 0.06, 1.0), accent_color=(0.96, 0.96, 0.98, 1.0), stripe_color=(0.92, 0.12, 0.16, 1.0), metallic_paint=0.50, livery_pattern="bull_wedge", top_speed_kmh=295, downforce_rating=7.9, mass_kg=1255),
    GTCarSpec("porsche_911_gt3_cup", "911 GT3 Cup", "Stuttgart One-Make", "11", "gt", "CUP", 2025, 4.585, 1.92, 1.27, 2.459, 1.62, 1.61, 0.340, 0.275, 0.310, 0.072, "rear_engine", "swan_neck", 0, False, 10, primary_color=(0.96, 0.96, 0.97, 1.0), secondary_color=(0.08, 0.09, 0.12, 1.0), accent_color=(0.92, 0.10, 0.12, 1.0), stripe_color=(0.12, 0.14, 0.18, 1.0), metallic_paint=0.14, livery_pattern="halo_panel", top_speed_kmh=286, downforce_rating=6.9, mass_kg=1260),
    GTCarSpec("toyota_gr_supra_gt4", "GR Supra GT4", "Fuji Clubsport", "90", "gt", "GT4", 2025, 4.46, 1.88, 1.28, 2.470, 1.60, 1.60, 0.335, 0.265, 0.285, 0.082, "front_engine", "gt4_compact", 0, False, 10, primary_color=(0.94, 0.95, 0.96, 1.0), secondary_color=(0.04, 0.042, 0.048, 1.0), accent_color=(0.88, 0.08, 0.10, 1.0), stripe_color=(0.12, 0.12, 0.14, 1.0), metallic_paint=0.22, livery_pattern="twin_band", top_speed_kmh=264, downforce_rating=6.0, mass_kg=1350),
    GTCarSpec("bmw_m4_gt4", "M4 GT4 EVO", "Bavaria Customer", "82", "gt", "GT4", 2025, 4.79, 1.92, 1.35, 2.857, 1.62, 1.61, 0.340, 0.265, 0.285, 0.088, "front_engine", "gt4_compact", 0, False, 10, primary_color=(0.06, 0.14, 0.42, 1.0), secondary_color=(0.03, 0.035, 0.045, 1.0), accent_color=(0.12, 0.68, 0.96, 1.0), stripe_color=(0.92, 0.10, 0.14, 1.0), metallic_paint=0.58, livery_pattern="swept_wing", top_speed_kmh=266, downforce_rating=5.9, mass_kg=1430),
    GTCarSpec("mercedes_amg_gt4", "AMG GT4", "Stuttgart Track", "19", "gt", "GT4", 2025, 4.62, 1.94, 1.28, 2.630, 1.63, 1.62, 0.338, 0.265, 0.285, 0.084, "front_engine", "gt4_compact", 0, False, 10, primary_color=(0.24, 0.27, 0.31, 1.0), secondary_color=(0.04, 0.045, 0.052, 1.0), accent_color=(0.02, 0.78, 0.72, 1.0), stripe_color=(0.92, 0.94, 0.96, 1.0), metallic_paint=0.76, livery_pattern="arrow_fade", top_speed_kmh=262, downforce_rating=5.8, mass_kg=1390),
    GTCarSpec("mclaren_artura_gt4", "Artura GT4", "Woking Junior", "24", "gt", "GT4", 2025, 4.54, 1.92, 1.20, 2.640, 1.62, 1.61, 0.335, 0.265, 0.295, 0.078, "mid_engine", "gt4_compact", 0, True, 10, primary_color=(0.96, 0.42, 0.04, 1.0), secondary_color=(0.038, 0.04, 0.046, 1.0), accent_color=(0.14, 0.64, 0.94, 1.0), stripe_color=(0.96, 0.96, 0.97, 1.0), metallic_paint=0.35, livery_pattern="diagonal_block", top_speed_kmh=268, downforce_rating=6.1, mass_kg=1310),
]

# Phase 3: 30 Real-World Rally1 / Rally2 / Rally3 / Rally4 / Historic Legend Specs
PHASE_3_RALLY_SPECS: List[RallyCarSpec] = [
    # Modern Rally1
    RallyCarSpec("toyota_gr_yaris_rally1", "GR Yaris Rally1", "Nagoya Gazoo Works", "33", "rally", "Rally1", 2025, 4.225, 1.875, 1.44, 2.630, 1.62, 1.62, 0.330, 0.235, 0.235, 0.165, "hatchback_modern", "wrc_box", True, True, True, 8, "gravel", primary_color=(0.04, 0.042, 0.048, 1.0), secondary_color=(0.92, 0.93, 0.95, 1.0), accent_color=(0.88, 0.08, 0.10, 1.0), stripe_color=(0.96, 0.96, 0.97, 1.0), livery_pattern="diagonal_block", top_speed_kmh=205, downforce_rating=6.0, mass_kg=1190),
    RallyCarSpec("hyundai_i20_rally1", "i20 N Rally1", "Alzenau Motorsport", "11", "rally", "Rally1", 2025, 4.220, 1.875, 1.42, 2.630, 1.62, 1.62, 0.330, 0.235, 0.235, 0.165, "hatchback_modern", "wrc_box", True, True, True, 8, "gravel", primary_color=(0.30, 0.62, 0.92, 1.0), secondary_color=(0.04, 0.06, 0.18, 1.0), accent_color=(0.98, 0.30, 0.12, 1.0), stripe_color=(0.96, 0.96, 0.98, 1.0), livery_pattern="chevron_split", top_speed_kmh=204, downforce_rating=6.0, mass_kg=1190),
    RallyCarSpec("ford_puma_rally1", "Puma Rally1", "Cumbria M-Squad", "13", "rally", "Rally1", 2025, 4.226, 1.875, 1.46, 2.600, 1.62, 1.62, 0.330, 0.235, 0.235, 0.172, "crossover_rally1", "wrc_box", True, True, True, 10, "gravel", primary_color=(0.06, 0.22, 0.68, 1.0), secondary_color=(0.04, 0.05, 0.10, 1.0), accent_color=(0.96, 0.96, 0.98, 1.0), stripe_color=(0.92, 0.12, 0.16, 1.0), livery_pattern="tricolor", top_speed_kmh=203, downforce_rating=5.9, mass_kg=1190),
    # Rally2 / R5
    RallyCarSpec("skoda_fabia_rs_rally2", "Fabia RS Rally2", "Mlada Works", "21", "rally", "Rally2", 2025, 4.108, 1.820, 1.46, 2.564, 1.58, 1.58, 0.320, 0.225, 0.225, 0.160, "hatchback_modern", "rally2_arch", True, False, True, 8, "gravel", primary_color=(0.08, 0.72, 0.22, 1.0), secondary_color=(0.035, 0.04, 0.045, 1.0), accent_color=(0.95, 0.96, 0.97, 1.0), stripe_color=(0.45, 0.96, 0.18, 1.0), livery_pattern="halo_panel", top_speed_kmh=196, downforce_rating=5.2, mass_kg=1230),
    RallyCarSpec("skoda_fabia_rally2_evo", "Fabia Rally2 Evo", "Bohemia Rally", "24", "rally", "Rally2", 2023, 3.997, 1.820, 1.47, 2.470, 1.58, 1.58, 0.320, 0.225, 0.225, 0.160, "hatchback_modern", "rally2_arch", True, False, True, 8, "gravel", primary_color=(0.95, 0.96, 0.97, 1.0), secondary_color=(0.06, 0.28, 0.12, 1.0), accent_color=(0.18, 0.86, 0.26, 1.0), stripe_color=(0.08, 0.10, 0.12, 1.0), livery_pattern="classic_stripe", top_speed_kmh=194, downforce_rating=5.0, mass_kg=1230),
    RallyCarSpec("toyota_gr_yaris_rally2", "GR Yaris Rally2", "Aichi Customer", "25", "rally", "Rally2", 2025, 3.995, 1.820, 1.45, 2.560, 1.58, 1.58, 0.320, 0.225, 0.225, 0.160, "hatchback_modern", "rally2_arch", True, False, True, 8, "gravel", primary_color=(0.95, 0.95, 0.96, 1.0), secondary_color=(0.05, 0.055, 0.062, 1.0), accent_color=(0.88, 0.08, 0.10, 1.0), stripe_color=(0.18, 0.19, 0.22, 1.0), livery_pattern="vertical_split", top_speed_kmh=195, downforce_rating=5.1, mass_kg=1230),
    RallyCarSpec("ford_fiesta_rally2", "Fiesta Rally2", "Dovenby Rally", "26", "rally", "Rally2", 2024, 4.065, 1.820, 1.47, 2.493, 1.58, 1.58, 0.320, 0.225, 0.225, 0.158, "hatchback_modern", "rally2_arch", True, False, True, 8, "tarmac", primary_color=(0.08, 0.28, 0.78, 1.0), secondary_color=(0.94, 0.95, 0.97, 1.0), accent_color=(0.92, 0.14, 0.18, 1.0), stripe_color=(0.16, 0.62, 0.96, 1.0), livery_pattern="twin_band", top_speed_kmh=193, downforce_rating=5.0, mass_kg=1230),
    RallyCarSpec("citroen_c3_rally2", "C3 Rally2", "Satory Customer", "27", "rally", "Rally2", 2024, 3.996, 1.820, 1.47, 2.540, 1.58, 1.58, 0.320, 0.225, 0.225, 0.160, "hatchback_modern", "rally2_arch", True, False, True, 8, "tarmac", primary_color=(0.86, 0.08, 0.10, 1.0), secondary_color=(0.95, 0.96, 0.97, 1.0), accent_color=(0.10, 0.12, 0.15, 1.0), stripe_color=(0.96, 0.78, 0.08, 1.0), livery_pattern="diagonal_block", top_speed_kmh=194, downforce_rating=5.0, mass_kg=1230),
    RallyCarSpec("hyundai_i20_rally2", "i20 N Rally2", "Alzenau Customer", "28", "rally", "Rally2", 2024, 4.040, 1.820, 1.45, 2.580, 1.58, 1.58, 0.320, 0.225, 0.225, 0.160, "hatchback_modern", "rally2_arch", True, False, True, 8, "gravel", primary_color=(0.24, 0.56, 0.88, 1.0), secondary_color=(0.06, 0.09, 0.22, 1.0), accent_color=(0.98, 0.32, 0.10, 1.0), stripe_color=(0.96, 0.96, 0.98, 1.0), livery_pattern="swept_wing", top_speed_kmh=194, downforce_rating=5.1, mass_kg=1230),
    RallyCarSpec("vw_polo_gti_r5", "Polo GTI R5", "Hannover Rally", "29", "rally", "Rally2", 2022, 4.053, 1.820, 1.46, 2.551, 1.58, 1.58, 0.320, 0.225, 0.225, 0.158, "hatchback_modern", "rally2_arch", True, False, True, 8, "tarmac", primary_color=(0.95, 0.96, 0.97, 1.0), secondary_color=(0.04, 0.12, 0.42, 1.0), accent_color=(0.14, 0.62, 0.94, 1.0), stripe_color=(0.90, 0.12, 0.16, 1.0), livery_pattern="tricolor", top_speed_kmh=195, downforce_rating=5.0, mass_kg=1230),
    RallyCarSpec("peugeot_208_t16_r5", "208 T16 R5", "Velizy Rally", "30", "rally", "Rally2", 2021, 3.962, 1.820, 1.46, 2.538, 1.58, 1.58, 0.320, 0.225, 0.225, 0.156, "hatchback_modern", "rally2_arch", True, False, True, 8, "tarmac", primary_color=(0.95, 0.95, 0.96, 1.0), secondary_color=(0.06, 0.08, 0.16, 1.0), accent_color=(0.96, 0.80, 0.08, 1.0), stripe_color=(0.88, 0.10, 0.12, 1.0), livery_pattern="bull_wedge", top_speed_kmh=192, downforce_rating=4.9, mass_kg=1230),
    # Rally3
    RallyCarSpec("ford_fiesta_rally3", "Fiesta Rally3", "Krakow Junior", "31", "rally", "Rally3", 2025, 4.065, 1.780, 1.47, 2.493, 1.54, 1.54, 0.315, 0.215, 0.215, 0.160, "hatchback_modern", "rally2_arch", True, False, True, 8, "gravel", primary_color=(0.08, 0.34, 0.84, 1.0), secondary_color=(0.95, 0.96, 0.98, 1.0), accent_color=(0.96, 0.72, 0.08, 1.0), stripe_color=(0.14, 0.16, 0.20, 1.0), livery_pattern="chevron_split", top_speed_kmh=186, downforce_rating=4.4, mass_kg=1210),
    RallyCarSpec("renault_clio_rally3", "Clio Rally3", "Dieppe Sport", "32", "rally", "Rally3", 2025, 4.050, 1.798, 1.44, 2.583, 1.55, 1.55, 0.315, 0.215, 0.215, 0.158, "hatchback_modern", "rally2_arch", True, False, True, 8, "tarmac", primary_color=(0.96, 0.76, 0.06, 1.0), secondary_color=(0.04, 0.042, 0.048, 1.0), accent_color=(0.95, 0.96, 0.98, 1.0), stripe_color=(0.14, 0.15, 0.18, 1.0), livery_pattern="diagonal_block", top_speed_kmh=185, downforce_rating=4.4, mass_kg=1210),
    # Rally4
    RallyCarSpec("peugeot_208_rally4", "208 Rally4", "Lion Junior", "41", "rally", "Rally4", 2025, 4.055, 1.745, 1.43, 2.540, 1.52, 1.52, 0.310, 0.205, 0.205, 0.152, "hatchback_modern", "wedge_lip", False, False, True, 8, "tarmac", primary_color=(0.95, 0.95, 0.96, 1.0), secondary_color=(0.04, 0.05, 0.08, 1.0), accent_color=(0.90, 0.12, 0.14, 1.0), stripe_color=(0.16, 0.44, 0.92, 1.0), livery_pattern="classic_stripe", top_speed_kmh=180, downforce_rating=3.8, mass_kg=1080),
    RallyCarSpec("ford_fiesta_rally4", "Fiesta Rally4", "Oval Cup", "42", "rally", "Rally4", 2025, 4.065, 1.735, 1.47, 2.493, 1.51, 1.51, 0.310, 0.205, 0.205, 0.154, "hatchback_modern", "wedge_lip", False, False, True, 8, "gravel", primary_color=(0.06, 0.26, 0.72, 1.0), secondary_color=(0.94, 0.95, 0.97, 1.0), accent_color=(0.96, 0.48, 0.06, 1.0), stripe_color=(0.96, 0.96, 0.98, 1.0), livery_pattern="twin_band", top_speed_kmh=178, downforce_rating=3.7, mass_kg=1080),
    RallyCarSpec("opel_corsa_rally4", "Corsa Rally4", "Russelsheim Cup", "43", "rally", "Rally4", 2025, 4.060, 1.765, 1.43, 2.538, 1.53, 1.53, 0.310, 0.205, 0.205, 0.152, "hatchback_modern", "wedge_lip", False, False, True, 8, "tarmac", primary_color=(0.96, 0.80, 0.04, 1.0), secondary_color=(0.04, 0.042, 0.048, 1.0), accent_color=(0.94, 0.95, 0.96, 1.0), stripe_color=(0.14, 0.15, 0.18, 1.0), livery_pattern="vertical_split", top_speed_kmh=179, downforce_rating=3.8, mass_kg=1080),
    RallyCarSpec("renault_clio_rally4", "Clio Rally4", "Alpine Trophy", "44", "rally", "Rally4", 2025, 4.050, 1.798, 1.44, 2.583, 1.53, 1.53, 0.310, 0.205, 0.205, 0.152, "hatchback_modern", "wedge_lip", False, False, True, 8, "tarmac", primary_color=(0.94, 0.95, 0.96, 1.0), secondary_color=(0.04, 0.045, 0.055, 1.0), accent_color=(0.98, 0.38, 0.04, 1.0), stripe_color=(0.12, 0.42, 0.90, 1.0), livery_pattern="arrow_fade", top_speed_kmh=180, downforce_rating=3.8, mass_kg=1080),
    # Historic Rally Legends (13 icons)
    RallyCarSpec("subaru_impreza_22b", "Impreza 22B STI", "Gunma Blue Legend", "55", "rally", "Historic", 1998, 4.365, 1.770, 1.39, 2.520, 1.52, 1.52, 0.320, 0.225, 0.225, 0.148, "sedan_box", "wrc_box", True, True, True, 10, "gravel", primary_color=(0.04, 0.22, 0.72, 1.0), secondary_color=(0.03, 0.09, 0.30, 1.0), accent_color=(0.96, 0.78, 0.08, 1.0), stripe_color=(0.96, 0.96, 0.97, 1.0), metallic_paint=0.55, livery_pattern="classic_stripe", top_speed_kmh=210, downforce_rating=4.8, mass_kg=1270),
    RallyCarSpec("subaru_impreza_wrc_2001", "Impreza WRC 2001", "Banbury Rally", "5", "rally", "Historic", 2001, 4.405, 1.770, 1.42, 2.525, 1.54, 1.54, 0.325, 0.225, 0.225, 0.160, "sedan_box", "wrc_biplane", True, True, True, 10, "gravel", primary_color=(0.04, 0.20, 0.70, 1.0), secondary_color=(0.03, 0.08, 0.28, 1.0), accent_color=(0.96, 0.80, 0.06, 1.0), stripe_color=(0.96, 0.96, 0.97, 1.0), metallic_paint=0.55, livery_pattern="swept_wing", top_speed_kmh=214, downforce_rating=5.2, mass_kg=1230),
    RallyCarSpec("mitsubishi_lancer_evo6", "Lancer Evo VI", "Okazaki Red", "1", "rally", "Historic", 1999, 4.350, 1.770, 1.41, 2.510, 1.52, 1.52, 0.320, 0.225, 0.225, 0.155, "sedan_box", "wrc_biplane", False, True, True, 10, "gravel", primary_color=(0.86, 0.05, 0.06, 1.0), secondary_color=(0.95, 0.96, 0.97, 1.0), accent_color=(0.08, 0.09, 0.11, 1.0), stripe_color=(0.96, 0.96, 0.97, 1.0), metallic_paint=0.25, livery_pattern="diagonal_block", top_speed_kmh=212, downforce_rating=5.1, mass_kg=1260),
    RallyCarSpec("mitsubishi_lancer_evo9", "Lancer Evo IX", "Tokyo Ralliart", "9", "rally", "Historic", 2006, 4.490, 1.770, 1.45, 2.625, 1.53, 1.53, 0.322, 0.225, 0.225, 0.155, "sedan_box", "wrc_box", False, True, True, 10, "tarmac", primary_color=(0.95, 0.95, 0.96, 1.0), secondary_color=(0.04, 0.042, 0.048, 1.0), accent_color=(0.88, 0.08, 0.10, 1.0), stripe_color=(0.96, 0.62, 0.06, 1.0), metallic_paint=0.22, livery_pattern="bull_wedge", top_speed_kmh=215, downforce_rating=5.2, mass_kg=1300),
    RallyCarSpec("audi_quattro_s1", "Quattro S1 E2", "Ingolstadt Group B", "2", "rally", "Historic", 1985, 4.240, 1.860, 1.34, 2.224, 1.54, 1.56, 0.320, 0.235, 0.245, 0.155, "sedan_box", "wrc_box", False, True, True, 8, "snow", primary_color=(0.95, 0.95, 0.94, 1.0), secondary_color=(0.04, 0.042, 0.048, 1.0), accent_color=(0.96, 0.80, 0.06, 1.0), stripe_color=(0.45, 0.46, 0.48, 1.0), metallic_paint=0.10, livery_pattern="tricolor", top_speed_kmh=220, downforce_rating=5.5, mass_kg=1090),
    RallyCarSpec("lancia_delta_integrale", "Delta HF Integrale", "Turin Heritage", "4", "rally", "Historic", 1992, 3.900, 1.770, 1.38, 2.480, 1.50, 1.50, 0.312, 0.215, 0.215, 0.148, "hatchback_modern", "whale_tail", True, True, True, 8, "tarmac", primary_color=(0.96, 0.95, 0.94, 1.0), secondary_color=(0.06, 0.14, 0.42, 1.0), accent_color=(0.88, 0.08, 0.10, 1.0), stripe_color=(0.14, 0.56, 0.92, 1.0), metallic_paint=0.12, livery_pattern="classic_stripe", top_speed_kmh=205, downforce_rating=4.5, mass_kg=1120),
    RallyCarSpec("lancia_stratos", "Stratos HF", "Piedmont Wedge", "1", "rally", "Historic", 1975, 3.710, 1.750, 1.11, 2.180, 1.48, 1.50, 0.305, 0.215, 0.235, 0.140, "wedge_classic", "wedge_lip", True, True, True, 6, "tarmac", primary_color=(0.96, 0.95, 0.94, 1.0), secondary_color=(0.04, 0.48, 0.18, 1.0), accent_color=(0.88, 0.08, 0.10, 1.0), stripe_color=(0.04, 0.48, 0.18, 1.0), metallic_paint=0.14, livery_pattern="chevron_split", top_speed_kmh=208, downforce_rating=4.2, mass_kg=980),
    RallyCarSpec("ford_escort_cosworth", "Escort RS Cosworth", "Boreham Whale", "6", "rally", "Historic", 1994, 4.211, 1.730, 1.42, 2.550, 1.49, 1.50, 0.315, 0.215, 0.215, 0.155, "hatchback_modern", "whale_tail", False, True, True, 8, "gravel", primary_color=(0.04, 0.28, 0.78, 1.0), secondary_color=(0.95, 0.96, 0.97, 1.0), accent_color=(0.92, 0.12, 0.14, 1.0), stripe_color=(0.96, 0.96, 0.98, 1.0), metallic_paint=0.45, livery_pattern="twin_band", top_speed_kmh=206, downforce_rating=4.7, mass_kg=1230),
    RallyCarSpec("peugeot_206_wrc", "206 WRC", "Sochaux Silver", "2", "rally", "Historic", 2002, 4.005, 1.770, 1.43, 2.468, 1.54, 1.54, 0.320, 0.225, 0.225, 0.158, "hatchback_modern", "wrc_box", True, False, True, 8, "tarmac", primary_color=(0.74, 0.77, 0.80, 1.0), secondary_color=(0.04, 0.045, 0.055, 1.0), accent_color=(0.88, 0.08, 0.10, 1.0), stripe_color=(0.96, 0.96, 0.98, 1.0), metallic_paint=0.72, livery_pattern="arrow_fade", top_speed_kmh=208, downforce_rating=5.0, mass_kg=1230),
    RallyCarSpec("citroen_c4_wrc", "C4 WRC", "Alsace Red", "1", "rally", "Historic", 2008, 4.274, 1.800, 1.45, 2.608, 1.56, 1.56, 0.322, 0.225, 0.225, 0.158, "hatchback_modern", "wrc_biplane", True, False, True, 10, "tarmac", primary_color=(0.88, 0.06, 0.08, 1.0), secondary_color=(0.95, 0.96, 0.97, 1.0), accent_color=(0.06, 0.10, 0.26, 1.0), stripe_color=(0.96, 0.80, 0.08, 1.0), metallic_paint=0.25, livery_pattern="classic_stripe", top_speed_kmh=210, downforce_rating=5.3, mass_kg=1230),
    RallyCarSpec("ford_focus_wrc", "Focus RS WRC", "Cumbria Green", "3", "rally", "Historic", 2007, 4.362, 1.800, 1.48, 2.640, 1.56, 1.56, 0.322, 0.225, 0.225, 0.160, "hatchback_modern", "wrc_box", True, False, True, 10, "gravel", primary_color=(0.95, 0.96, 0.97, 1.0), secondary_color=(0.06, 0.42, 0.18, 1.0), accent_color=(0.06, 0.24, 0.72, 1.0), stripe_color=(0.88, 0.10, 0.12, 1.0), metallic_paint=0.20, livery_pattern="swept_wing", top_speed_kmh=209, downforce_rating=5.2, mass_kg=1230),
    RallyCarSpec("toyota_celica_gt4", "Celica GT-Four", "Cologne Castrol", "3", "rally", "Historic", 1995, 4.420, 1.750, 1.30, 2.535, 1.51, 1.51, 0.315, 0.215, 0.215, 0.150, "sedan_box", "whale_tail", False, True, True, 8, "gravel", primary_color=(0.96, 0.96, 0.96, 1.0), secondary_color=(0.04, 0.44, 0.16, 1.0), accent_color=(0.88, 0.08, 0.10, 1.0), stripe_color=(0.04, 0.44, 0.16, 1.0), metallic_paint=0.14, livery_pattern="diagonal_block", top_speed_kmh=206, downforce_rating=4.6, mass_kg=1200),
    RallyCarSpec("mini_jcw_wrc", "JCW WRC", "Oxford Works", "37", "rally", "Historic", 2011, 4.110, 1.820, 1.51, 2.595, 1.58, 1.58, 0.320, 0.225, 0.225, 0.168, "crossover_rally1", "wrc_box", True, False, True, 10, "gravel", primary_color=(0.82, 0.05, 0.06, 1.0), secondary_color=(0.95, 0.95, 0.96, 1.0), accent_color=(0.06, 0.08, 0.12, 1.0), stripe_color=(0.96, 0.96, 0.98, 1.0), metallic_paint=0.35, livery_pattern="halo_panel", top_speed_kmh=198, downforce_rating=4.8, mass_kg=1200),
]

# Phase 4 Expansion: 6 GT4 + 5 GT2 + 6 GTE + 4 Endurance Prototypes + 1 Rally3 + 1 Rally4 + 6 Group B/Classic Rally (29 unique vehicles)
PHASE_4_EXPANSION_SPECS: List[GTCarSpec | RallyCarSpec] = [
    # --- 6 GT4 ---
    GTCarSpec("porsche_718_cayman_gt4_rs", "718 Cayman GT4 RS CS", "Weissach Clubsport", "718", "gt", "GT4", 2025, 4.456, 1.822, 1.276, 2.482, 1.56, 1.55, 0.335, 0.255, 0.285, 0.082, "mid_engine", "swan_neck", 0, False, 10, primary_color=(0.94, 0.95, 0.96, 1.0), secondary_color=(0.04, 0.042, 0.048, 1.0), accent_color=(0.90, 0.08, 0.12, 1.0), stripe_color=(0.96, 0.78, 0.06, 1.0), metallic_paint=0.20, livery_pattern="classic_stripe", top_speed_kmh=268, downforce_rating=6.1, mass_kg=1330),
    GTCarSpec("aston_martin_vantage_gt4", "Vantage GT4", "Gaydon Clubsport", "7", "gt", "GT4", 2025, 4.495, 1.930, 1.270, 2.694, 1.63, 1.62, 0.338, 0.265, 0.285, 0.084, "front_engine", "gt4_compact", 0, False, 10, primary_color=(0.03, 0.28, 0.20, 1.0), secondary_color=(0.03, 0.04, 0.038, 1.0), accent_color=(0.72, 0.96, 0.12, 1.0), stripe_color=(0.94, 0.96, 0.94, 1.0), metallic_paint=0.62, livery_pattern="swept_wing", top_speed_kmh=263, downforce_rating=5.9, mass_kg=1440),
    GTCarSpec("chevrolet_camaro_gt4r", "Camaro GT4.R", "Detroit Muscle GT", "20", "gt", "GT4", 2024, 4.784, 1.900, 1.335, 2.812, 1.62, 1.61, 0.342, 0.275, 0.295, 0.086, "front_engine", "gt4_compact", 0, False, 10, primary_color=(0.96, 0.80, 0.04, 1.0), secondary_color=(0.038, 0.04, 0.046, 1.0), accent_color=(0.12, 0.13, 0.16, 1.0), stripe_color=(0.96, 0.96, 0.97, 1.0), metallic_paint=0.22, livery_pattern="twin_band", top_speed_kmh=265, downforce_rating=5.8, mass_kg=1420),
    GTCarSpec("ford_mustang_gt4", "Mustang GT4", "Dearborn Clubsport", "59", "gt", "GT4", 2025, 4.810, 1.920, 1.345, 2.718, 1.62, 1.61, 0.342, 0.275, 0.295, 0.086, "front_engine", "gt4_compact", 0, False, 10, primary_color=(0.06, 0.26, 0.76, 1.0), secondary_color=(0.035, 0.042, 0.06, 1.0), accent_color=(0.96, 0.96, 0.98, 1.0), stripe_color=(0.92, 0.14, 0.16, 1.0), metallic_paint=0.50, livery_pattern="vertical_split", top_speed_kmh=264, downforce_rating=5.8, mass_kg=1460),
    GTCarSpec("audi_r8_lms_gt4", "R8 LMS GT4", "Ingolstadt Clubsport", "42", "gt", "GT4", 2024, 4.460, 1.940, 1.240, 2.650, 1.64, 1.63, 0.338, 0.265, 0.295, 0.082, "mid_engine", "gt4_compact", 0, False, 10, primary_color=(0.72, 0.74, 0.78, 1.0), secondary_color=(0.04, 0.042, 0.048, 1.0), accent_color=(0.88, 0.08, 0.10, 1.0), stripe_color=(0.96, 0.96, 0.97, 1.0), metallic_paint=0.70, livery_pattern="chevron_split", top_speed_kmh=266, downforce_rating=6.0, mass_kg=1460),
    GTCarSpec("alpine_a110_gt4", "A110 GT4", "Dieppe Lightweight", "36", "gt", "GT4", 2025, 4.180, 1.800, 1.245, 2.420, 1.56, 1.55, 0.328, 0.245, 0.265, 0.082, "mid_engine", "gt4_compact", 0, False, 10, primary_color=(0.06, 0.32, 0.84, 1.0), secondary_color=(0.038, 0.042, 0.052, 1.0), accent_color=(0.94, 0.24, 0.56, 1.0), stripe_color=(0.96, 0.96, 0.98, 1.0), metallic_paint=0.58, livery_pattern="tricolor", top_speed_kmh=258, downforce_rating=5.9, mass_kg=1080),
    # --- 5 GT2 ---
    GTCarSpec("porsche_911_gt2_rs_cs", "911 GT2 RS Clubsport", "Weissach Twin-Turbo", "2", "gt", "GT2", 2024, 4.743, 1.978, 1.270, 2.457, 1.65, 1.64, 0.348, 0.295, 0.325, 0.072, "rear_engine", "swan_neck", 1, False, 10, primary_color=(0.94, 0.95, 0.96, 1.0), secondary_color=(0.04, 0.045, 0.052, 1.0), accent_color=(0.92, 0.08, 0.12, 1.0), stripe_color=(0.12, 0.14, 0.18, 1.0), metallic_paint=0.22, livery_pattern="diagonal_block", top_speed_kmh=316, downforce_rating=7.1, mass_kg=1390),
    GTCarSpec("audi_r8_lms_gt2", "R8 LMS GT2", "Ingolstadt V10", "18", "gt", "GT2", 2024, 4.570, 1.995, 1.235, 2.650, 1.66, 1.65, 0.346, 0.295, 0.325, 0.070, "mid_engine", "upright", 1, True, 10, primary_color=(0.95, 0.95, 0.96, 1.0), secondary_color=(0.04, 0.042, 0.048, 1.0), accent_color=(0.88, 0.08, 0.10, 1.0), stripe_color=(0.96, 0.80, 0.08, 1.0), metallic_paint=0.25, livery_pattern="bull_wedge", top_speed_kmh=318, downforce_rating=7.2, mass_kg=1350),
    GTCarSpec("ktm_xbow_gt2", "X-Bow GT2", "Mattighofen Carbon", "17", "gt", "GT2", 2025, 4.678, 2.040, 1.140, 2.850, 1.70, 1.69, 0.340, 0.295, 0.325, 0.068, "mid_engine", "swan_neck", 2, True, 10, primary_color=(0.98, 0.36, 0.02, 1.0), secondary_color=(0.035, 0.038, 0.044, 1.0), accent_color=(0.96, 0.96, 0.98, 1.0), stripe_color=(0.12, 0.14, 0.18, 1.0), metallic_paint=0.18, livery_pattern="halo_panel", top_speed_kmh=312, downforce_rating=7.4, mass_kg=1048),
    GTCarSpec("lamborghini_huracan_st_evo2", "Huracán Super Trofeo EVO2", "Sant'Agata One-Make", "6", "gt", "GT2", 2025, 4.550, 2.030, 1.165, 2.620, 1.71, 1.70, 0.342, 0.305, 0.330, 0.064, "mid_engine", "upright", 2, True, 12, primary_color=(0.04, 0.042, 0.048, 1.0), secondary_color=(0.30, 0.84, 0.08, 1.0), accent_color=(0.36, 0.92, 0.10, 1.0), stripe_color=(0.96, 0.96, 0.97, 1.0), metallic_paint=0.35, livery_pattern="chevron_split", top_speed_kmh=314, downforce_rating=7.3, mass_kg=1270),
    GTCarSpec("maserati_mc20_gt2", "MC20 GT2", "Modena Trident", "1", "gt", "GT2", 2025, 4.669, 2.020, 1.224, 2.700, 1.69, 1.68, 0.345, 0.295, 0.325, 0.068, "mid_engine", "swan_neck", 1, True, 10, primary_color=(0.04, 0.18, 0.56, 1.0), secondary_color=(0.035, 0.042, 0.06, 1.0), accent_color=(0.96, 0.96, 0.98, 1.0), stripe_color=(0.90, 0.08, 0.12, 1.0), metallic_paint=0.58, livery_pattern="arrow_fade", top_speed_kmh=319, downforce_rating=7.2, mass_kg=1280),
    # --- 6 GTE ---
    GTCarSpec("ferrari_488_gte_evo", "488 GTE EVO", "Maranello Le Mans", "51", "gt", "GTE", 2023, 4.600, 2.045, 1.205, 2.650, 1.71, 1.70, 0.345, 0.305, 0.335, 0.062, "mid_engine", "swan_neck", 2, False, 10, primary_color=(0.76, 0.03, 0.04, 1.0), secondary_color=(0.038, 0.04, 0.046, 1.0), accent_color=(0.96, 0.80, 0.08, 1.0), stripe_color=(0.04, 0.56, 0.22, 1.0), metallic_paint=0.26, livery_pattern="classic_stripe", top_speed_kmh=304, downforce_rating=8.4, mass_kg=1245),
    GTCarSpec("porsche_911_rsr_19", "911 RSR-19", "Weissach Mid-Flat6", "91", "gt", "GTE", 2023, 4.593, 2.042, 1.275, 2.513, 1.71, 1.72, 0.345, 0.305, 0.335, 0.064, "mid_engine", "swan_neck", 2, False, 10, primary_color=(0.95, 0.96, 0.97, 1.0), secondary_color=(0.04, 0.045, 0.052, 1.0), accent_color=(0.88, 0.08, 0.12, 1.0), stripe_color=(0.96, 0.78, 0.08, 1.0), metallic_paint=0.18, livery_pattern="tricolor", top_speed_kmh=303, downforce_rating=8.5, mass_kg=1245),
    GTCarSpec("corvette_c8r_gte", "Corvette C8.R", "Detroit Endurance", "63", "gt", "GTE", 2023, 4.630, 2.050, 1.205, 2.722, 1.72, 1.71, 0.345, 0.305, 0.335, 0.062, "mid_engine", "swan_neck", 2, False, 10, primary_color=(0.96, 0.80, 0.04, 1.0), secondary_color=(0.035, 0.038, 0.044, 1.0), accent_color=(0.74, 0.76, 0.79, 1.0), stripe_color=(0.12, 0.14, 0.18, 1.0), metallic_paint=0.25, livery_pattern="diagonal_block", top_speed_kmh=305, downforce_rating=8.4, mass_kg=1255),
    GTCarSpec("aston_martin_vantage_gte", "Vantage GTE", "Gaydon Endurance", "95", "gt", "GTE", 2023, 4.550, 2.045, 1.245, 2.694, 1.71, 1.70, 0.345, 0.305, 0.335, 0.064, "front_engine", "swan_neck", 2, False, 10, primary_color=(0.02, 0.24, 0.18, 1.0), secondary_color=(0.03, 0.04, 0.038, 1.0), accent_color=(0.72, 0.96, 0.10, 1.0), stripe_color=(0.94, 0.96, 0.94, 1.0), metallic_paint=0.64, livery_pattern="swept_wing", top_speed_kmh=302, downforce_rating=8.3, mass_kg=1250),
    GTCarSpec("bmw_m8_gte", "M8 GTE", "Munich Big-Coupes", "82", "gt", "GTE", 2022, 4.980, 2.046, 1.212, 2.880, 1.72, 1.71, 0.348, 0.305, 0.335, 0.064, "front_engine", "upright", 2, False, 10, primary_color=(0.95, 0.96, 0.98, 1.0), secondary_color=(0.04, 0.10, 0.38, 1.0), accent_color=(0.14, 0.56, 0.94, 1.0), stripe_color=(0.90, 0.08, 0.12, 1.0), metallic_paint=0.35, livery_pattern="vertical_split", top_speed_kmh=306, downforce_rating=8.2, mass_kg=1260),
    GTCarSpec("ford_gt_gte", "Ford GT GTE", "Dearborn Le Mans", "66", "gt", "GTE", 2021, 4.865, 2.050, 1.110, 2.710, 1.72, 1.71, 0.342, 0.305, 0.335, 0.058, "mid_engine", "upright", 2, True, 10, primary_color=(0.05, 0.22, 0.72, 1.0), secondary_color=(0.95, 0.96, 0.98, 1.0), accent_color=(0.90, 0.08, 0.12, 1.0), stripe_color=(0.96, 0.96, 0.98, 1.0), metallic_paint=0.45, livery_pattern="twin_band", top_speed_kmh=309, downforce_rating=8.6, mass_kg=1240),
    # --- 4 Endurance / Hypercar / LMDh Prototypes (separate category="endurance"!) ---
    GTCarSpec("ferrari_499p", "499P Hypercar", "Maranello Endurance", "50", "endurance", "Endurance", 2025, 5.000, 2.000, 1.060, 3.148, 1.68, 1.66, 0.355, 0.310, 0.340, 0.050, "prototype_lmdh", "swan_neck", 2, True, 10, primary_color=(0.78, 0.03, 0.04, 1.0), secondary_color=(0.038, 0.04, 0.046, 1.0), accent_color=(0.96, 0.80, 0.08, 1.0), stripe_color=(0.96, 0.96, 0.98, 1.0), metallic_paint=0.25, livery_pattern="classic_stripe", top_speed_kmh=338, downforce_rating=9.2, mass_kg=1030),
    GTCarSpec("porsche_963", "963 LMDh", "Weissach Prototype", "6", "endurance", "Endurance", 2025, 5.100, 2.000, 1.060, 3.148, 1.68, 1.66, 0.355, 0.310, 0.340, 0.050, "prototype_lmdh", "swan_neck", 2, True, 10, primary_color=(0.95, 0.96, 0.97, 1.0), secondary_color=(0.04, 0.042, 0.048, 1.0), accent_color=(0.88, 0.08, 0.10, 1.0), stripe_color=(0.12, 0.14, 0.18, 1.0), metallic_paint=0.22, livery_pattern="diagonal_block", top_speed_kmh=336, downforce_rating=9.2, mass_kg=1030),
    GTCarSpec("cadillac_v_series_r", "V-Series.R LMDh", "Detroit Prototype", "2", "endurance", "Endurance", 2025, 5.100, 2.000, 1.060, 3.148, 1.68, 1.66, 0.355, 0.310, 0.340, 0.050, "prototype_lmdh", "upright", 2, True, 10, primary_color=(0.96, 0.80, 0.04, 1.0), secondary_color=(0.04, 0.042, 0.048, 1.0), accent_color=(0.08, 0.34, 0.88, 1.0), stripe_color=(0.90, 0.10, 0.12, 1.0), metallic_paint=0.30, livery_pattern="chevron_split", top_speed_kmh=335, downforce_rating=9.1, mass_kg=1030),
    GTCarSpec("bmw_m_hybrid_v8", "M Hybrid V8 LMDh", "Munich Prototype", "20", "endurance", "Endurance", 2025, 5.100, 2.000, 1.060, 3.148, 1.68, 1.66, 0.355, 0.310, 0.340, 0.050, "prototype_lmdh", "swan_neck", 2, True, 10, primary_color=(0.95, 0.96, 0.98, 1.0), secondary_color=(0.04, 0.09, 0.34, 1.0), accent_color=(0.14, 0.56, 0.94, 1.0), stripe_color=(0.90, 0.08, 0.12, 1.0), metallic_paint=0.32, livery_pattern="tricolor", top_speed_kmh=334, downforce_rating=9.1, mass_kg=1030),
    # --- 1 Rally3 ---
    RallyCarSpec("skoda_fabia_rally3", "Fabia Rally3", "Bohemia Junior 4WD", "33", "rally", "Rally3", 2025, 4.108, 1.800, 1.46, 2.564, 1.56, 1.56, 0.315, 0.215, 0.215, 0.160, "hatchback_modern", "rally2_arch", True, False, True, 8, "gravel", primary_color=(0.06, 0.68, 0.20, 1.0), secondary_color=(0.04, 0.045, 0.05, 1.0), accent_color=(0.95, 0.96, 0.97, 1.0), stripe_color=(0.55, 0.96, 0.18, 1.0), livery_pattern="halo_panel", top_speed_kmh=186, downforce_rating=4.5, mass_kg=1210),
    # --- 1 Rally4 ---
    RallyCarSpec("lancia_ypsilon_rally4", "Ypsilon Rally4 HF", "Turin Junior", "45", "rally", "Rally4", 2025, 4.080, 1.760, 1.44, 2.540, 1.53, 1.53, 0.310, 0.205, 0.205, 0.152, "hatchback_modern", "wedge_lip", False, False, True, 8, "tarmac", primary_color=(0.96, 0.95, 0.94, 1.0), secondary_color=(0.06, 0.14, 0.42, 1.0), accent_color=(0.90, 0.08, 0.12, 1.0), stripe_color=(0.14, 0.56, 0.92, 1.0), livery_pattern="classic_stripe", top_speed_kmh=181, downforce_rating=3.9, mass_kg=1080),
    # --- 6 Group B / Classic Rally Legends ---
    RallyCarSpec("lancia_delta_s4", "Delta S4 Group B", "Turin Twin-Charge", "4", "rally", "Historic", 1986, 3.990, 1.880, 1.40, 2.440, 1.58, 1.60, 0.320, 0.235, 0.255, 0.155, "hatchback_modern", "wrc_box", True, True, True, 8, "gravel", primary_color=(0.96, 0.95, 0.94, 1.0), secondary_color=(0.06, 0.16, 0.48, 1.0), accent_color=(0.90, 0.08, 0.12, 1.0), stripe_color=(0.16, 0.58, 0.94, 1.0), livery_pattern="classic_stripe", top_speed_kmh=225, downforce_rating=5.6, mass_kg=890),
    RallyCarSpec("peugeot_205_t16_e2", "205 Turbo 16 E2", "Sochaux Group B", "1", "rally", "Historic", 1986, 3.825, 1.700, 1.35, 2.540, 1.48, 1.50, 0.315, 0.225, 0.245, 0.152, "hatchback_modern", "wrc_box", True, True, True, 8, "gravel", primary_color=(0.95, 0.95, 0.96, 1.0), secondary_color=(0.06, 0.12, 0.32, 1.0), accent_color=(0.90, 0.08, 0.12, 1.0), stripe_color=(0.96, 0.80, 0.06, 1.0), livery_pattern="tricolor", top_speed_kmh=222, downforce_rating=5.5, mass_kg=910),
    RallyCarSpec("ford_rs200", "RS200 Group B", "Boreham Mid-4WD", "10", "rally", "Historic", 1986, 4.000, 1.752, 1.32, 2.530, 1.52, 1.54, 0.318, 0.225, 0.245, 0.152, "wedge_classic", "wrc_biplane", True, True, True, 8, "gravel", primary_color=(0.95, 0.96, 0.97, 1.0), secondary_color=(0.06, 0.24, 0.72, 1.0), accent_color=(0.14, 0.56, 0.94, 1.0), stripe_color=(0.90, 0.10, 0.12, 1.0), livery_pattern="twin_band", top_speed_kmh=224, downforce_rating=5.2, mass_kg=1050),
    RallyCarSpec("mg_metro_6r4", "Metro 6R4 Group B", "Oxford V6 Cube", "15", "rally", "Historic", 1986, 3.657, 1.836, 1.40, 2.410, 1.55, 1.56, 0.310, 0.225, 0.245, 0.155, "hatchback_modern", "wrc_box", False, True, True, 6, "gravel", primary_color=(0.95, 0.95, 0.96, 1.0), secondary_color=(0.05, 0.22, 0.68, 1.0), accent_color=(0.90, 0.08, 0.12, 1.0), stripe_color=(0.16, 0.56, 0.92, 1.0), livery_pattern="diagonal_block", top_speed_kmh=216, downforce_rating=5.1, mass_kg=1020),
    RallyCarSpec("lancia_037_rally", "037 Rally Group B", "Turin RWD Legend", "1", "rally", "Historic", 1983, 3.915, 1.850, 1.24, 2.440, 1.54, 1.56, 0.315, 0.225, 0.255, 0.145, "wedge_classic", "wrc_box", True, True, True, 8, "tarmac", primary_color=(0.96, 0.95, 0.94, 1.0), secondary_color=(0.06, 0.16, 0.48, 1.0), accent_color=(0.90, 0.08, 0.12, 1.0), stripe_color=(0.14, 0.56, 0.92, 1.0), livery_pattern="classic_stripe", top_speed_kmh=220, downforce_rating=4.9, mass_kg=960),
    RallyCarSpec("renault_5_turbo", "5 Turbo Maxi", "Dieppe Mid-RWD", "9", "rally", "Historic", 1985, 3.664, 1.752, 1.32, 2.430, 1.48, 1.52, 0.305, 0.205, 0.245, 0.142, "hatchback_modern", "wedge_lip", False, True, True, 6, "tarmac", primary_color=(0.96, 0.78, 0.04, 1.0), secondary_color=(0.04, 0.042, 0.048, 1.0), accent_color=(0.95, 0.96, 0.98, 1.0), stripe_color=(0.90, 0.10, 0.12, 1.0), livery_pattern="vertical_split", top_speed_kmh=204, downforce_rating=4.2, mass_kg=970),
]

VehicleSpec = F1CarSpec | GTCarSpec | RallyCarSpec


def get_spec_by_id(car_id: str) -> VehicleSpec:
    for pool in (PHASE_1_F1_SPECS, PHASE_2_GT_SPECS, PHASE_3_RALLY_SPECS, PHASE_4_EXPANSION_SPECS):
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


def all_vehicle_ids() -> List[str]:
    return all_phase1_ids() + all_phase2_ids() + all_phase3_ids() + all_phase4_ids()
