"""Real-world specifications & distinct parametric centerline generators for all 36 NASCAR circuits.

Categories:
  - superspeedways (4)
  - intermediate (10)
  - short_tracks (8)
  - road_courses (10)
  - dirt_ovals (4)

Scale: 1 Blender unit = 1.0 meter. Smooth progressive banking transitions.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import List, Tuple


@dataclass(frozen=True)
class NascarCircuitSpec:
    id: str
    name: str
    location: str
    category: str             # superspeedways | intermediate | short_tracks | road_courses | dirt_ovals
    shape: str                # tri_oval | rect_oval | triangle | quad_oval | d_oval | egg_oval | paperclip | bowl | dogleg | flat_mile | dirt_oval | road
    length_miles: float
    turns: int
    width_m: float            # racing surface width in meters
    max_banking_deg: float
    straight_banking_deg: float
    banking_label: str
    surface: str              # asphalt | concrete | dirt
    elevation_delta_m: float
    default_laps: int
    night_capable: bool
    biome: str = "american_speedway"
    # Optional custom normalized control points for the 10 road courses
    road_pts: Tuple[Tuple[float, float], ...] = ()


NASCAR_CIRCUITS: List[NascarCircuitSpec] = [
    # ==================== SUPERSPEEDWAYS (4) ====================
    NascarCircuitSpec("daytona_speedway", "Daytona International Speedway", "Daytona Beach, FL", "superspeedways", "tri_oval", 2.500, 4, 21.0, 31.0, 18.0, "31° turns / 18° tri-oval", "asphalt", 2.0, 200, True, "florida_coast"),
    NascarCircuitSpec("talladega_superspeedway", "Talladega Superspeedway", "Lincoln, AL", "superspeedways", "tri_oval", 2.660, 4, 22.0, 33.0, 16.5, "33° turns / 16.5° tri-oval", "asphalt", 2.5, 188, False, "southern_hills"),
    NascarCircuitSpec("indianapolis_oval", "Indianapolis Motor Speedway", "Speedway, IN", "superspeedways", "rect_oval", 2.500, 4, 15.2, 9.2, 0.0, "9.2° all four turns", "asphalt", 1.0, 160, False, "midwest_park"),
    NascarCircuitSpec("pocono_raceway", "Pocono Raceway", "Long Pond, PA", "superspeedways", "triangle", 2.500, 3, 21.0, 14.0, 0.0, "14° T1 / 8° T2 / 6° T3", "asphalt", 4.5, 160, False, "pocono_mountains"),

    # ==================== INTERMEDIATE OVALS (10) ====================
    NascarCircuitSpec("charlotte_oval", "Charlotte Motor Speedway", "Concord, NC", "intermediate", "quad_oval", 1.500, 4, 17.5, 24.0, 5.0, "24° turns / 5° quad-oval", "asphalt", 2.0, 400, True),
    NascarCircuitSpec("las_vegas_oval", "Las Vegas Motor Speedway", "Las Vegas, NV", "intermediate", "tri_oval", 1.500, 4, 18.5, 20.0, 9.0, "20° progressive turns / 9° front", "asphalt", 3.8, 267, True, "desert_night"),
    NascarCircuitSpec("kansas_speedway", "Kansas Speedway", "Kansas City, KS", "intermediate", "tri_oval", 1.500, 4, 18.5, 20.0, 10.4, "17–20° progressive turns", "asphalt", 2.0, 267, True, "midwest_park"),
    NascarCircuitSpec("texas_motor_speedway", "Texas Motor Speedway", "Fort Worth, TX", "intermediate", "quad_oval", 1.500, 4, 18.0, 24.0, 5.0, "20° T1-2 / 24° T3-4", "asphalt", 1.8, 267, True),
    NascarCircuitSpec("michigan_speedway", "Michigan International Speedway", "Brooklyn, MI", "intermediate", "d_oval", 2.000, 4, 22.0, 18.0, 12.0, "18° turns / 12° front", "asphalt", 2.5, 200, False, "midwest_park"),
    NascarCircuitSpec("homestead_miami", "Homestead-Miami Speedway", "Homestead, FL", "intermediate", "d_oval", 1.500, 4, 18.0, 20.0, 3.0, "18–20° variable turns", "asphalt", 1.5, 267, True, "florida_coast"),
    NascarCircuitSpec("atlanta_speedway", "Atlanta Motor Speedway", "Hampton, GA", "intermediate", "quad_oval", 1.540, 4, 16.5, 28.0, 5.0, "28° turns / 5° quad-oval", "asphalt", 2.0, 260, True, "southern_hills"),
    NascarCircuitSpec("auto_club_speedway", "Auto Club Speedway (Historic)", "Fontana, CA", "intermediate", "d_oval", 2.000, 4, 22.5, 14.0, 11.0, "14° turns / 11° front", "asphalt", 2.0, 200, False, "desert_night"),
    NascarCircuitSpec("nashville_superspeedway", "Nashville Superspeedway", "Lebanon, TN", "intermediate", "d_oval", 1.330, 4, 17.5, 14.0, 9.0, "14° turns / 9° front", "concrete", 1.5, 300, True, "southern_hills"),
    NascarCircuitSpec("darlington_raceway", "Darlington Raceway", "Darlington, SC", "intermediate", "egg_oval", 1.366, 4, 16.0, 25.0, 3.0, "25° T1-2 / 23° T3-4 (egg)", "asphalt", 1.5, 367, True, "southern_hills"),

    # ==================== SHORT TRACKS (8) ====================
    NascarCircuitSpec("bristol_motor_speedway", "Bristol Motor Speedway", "Bristol, TN", "short_tracks", "bowl", 0.533, 4, 12.2, 28.0, 5.0, "24–28° concrete bowl", "concrete", 1.2, 500, True, "southern_hills"),
    NascarCircuitSpec("martinsville_speedway", "Martinsville Speedway", "Ridgeway, VA", "short_tracks", "paperclip", 0.526, 4, 16.8, 12.0, 0.0, "12° paperclip turns", "concrete", 0.8, 500, True, "southern_hills"),
    NascarCircuitSpec("richmond_raceway", "Richmond Raceway", "Richmond, VA", "short_tracks", "d_oval", 0.750, 4, 18.0, 14.0, 8.0, "14° turns / 8° front", "asphalt", 1.0, 400, True, "southern_hills"),
    NascarCircuitSpec("iowa_speedway", "Iowa Speedway", "Newton, IA", "short_tracks", "d_oval", 0.875, 4, 17.5, 14.0, 10.0, "12–14° progressive turns", "asphalt", 1.2, 350, True, "midwest_park"),
    NascarCircuitSpec("north_wilkesboro", "North Wilkesboro Speedway", "North Wilkesboro, NC", "short_tracks", "d_oval", 0.625, 4, 14.0, 14.0, 4.0, "14° turns / uphill-downhill", "asphalt", 4.2, 400, True, "southern_hills"),
    NascarCircuitSpec("phoenix_raceway", "Phoenix Raceway", "Avondale, AZ", "short_tracks", "dogleg", 1.000, 4, 18.5, 11.0, 3.0, "8–9° T1-2 / 10–11° T3-4", "asphalt", 1.5, 312, False, "desert_night"),
    NascarCircuitSpec("new_hampshire_oval", "New Hampshire Motor Speedway", "Loudon, NH", "short_tracks", "flat_mile", 1.058, 4, 16.5, 7.0, 1.0, "2–7° flat turns", "asphalt", 1.5, 301, False, "pocono_mountains"),
    NascarCircuitSpec("wwt_raceway_gateway", "World Wide Technology Raceway", "Madison, IL", "short_tracks", "egg_oval", 1.250, 4, 18.0, 11.0, 0.0, "11° T1-2 / 9° T3-4", "asphalt", 1.2, 240, True, "midwest_park"),
    NascarCircuitSpec("dover_motor_speedway", "Dover Motor Speedway", "Dover, DE", "short_tracks", "d_oval", 1.000, 4, 15.5, 24.0, 9.0, "24° concrete turns / 9° straights", "concrete", 2.0, 400, False, "pocono_mountains"),

    # ==================== ROAD COURSES (10) ====================
    NascarCircuitSpec("watkins_glen_nascar", "Watkins Glen International", "Watkins Glen, NY", "road_courses", "road", 2.454, 7, 13.5, 6.0, 0.0, "Up to 6° Ess/Carousel", "asphalt", 24.0, 90, False, "pocono_mountains",
        ((-120, 60), (-20, 60), (80, 65), (120, 20), (85, -30), (130, -75), (40, -110), (-60, -90), (-110, -45), (-150, 0), (-160, 40))),
    NascarCircuitSpec("cota_nascar", "Circuit of the Americas", "Austin, TX", "road_courses", "road", 3.410, 20, 15.0, 3.0, 0.0, "40 m Turn 1 climb", "asphalt", 38.0, 68, False, "desert_night",
        ((130, 100), (-60, 100), (-155, 105), (-200, 70), (-150, 25), (-115, -5), (-145, -50), (-110, -85), (-145, -125), (-60, -140), (60, -115), (180, -70), (215, -15), (165, 25), (200, 65), (190, 95))),
    NascarCircuitSpec("sonoma_raceway", "Sonoma Raceway", "Sonoma, CA", "road_courses", "road", 1.990, 12, 12.5, 4.0, 0.0, "48 m hillside elevation", "asphalt", 32.0, 110, False, "southern_hills",
        ((-110, 50), (-20, 75), (70, 90), (135, 50), (110, -15), (145, -60), (80, -105), (-10, -85), (-70, -105), (-140, -55), (-135, 5))),
    NascarCircuitSpec("chicago_street", "Chicago Street Course", "Chicago, IL", "road_courses", "road", 2.200, 12, 13.0, 0.0, 0.0, "Flat urban street grid", "asphalt", 2.0, 75, True, "midwest_park",
        ((-130, 55), (10, 55), (115, 55), (115, -15), (45, -15), (45, -80), (-55, -80), (-55, -115), (-130, -115), (-130, -15))),
    NascarCircuitSpec("charlotte_roval", "Charlotte Motor Speedway Roval", "Concord, NC", "road_courses", "road", 2.280, 17, 14.0, 24.0, 3.0, "24° outer oval / flat infield", "asphalt", 9.0, 109, True, "american_speedway",
        ((-125, 65), (-20, 65), (90, 65), (145, 30), (115, -25), (45, -10), (15, -55), (-55, -35), (-85, -75), (-140, -50), (-165, 10))),
    NascarCircuitSpec("indy_road_course", "Indianapolis Motor Speedway RC", "Speedway, IN", "road_courses", "road", 2.439, 14, 14.0, 9.0, 0.0, "9° banked T14 / flat infield", "asphalt", 2.5, 82, False, "midwest_park",
        ((-140, 60), (0, 60), (120, 60), (120, -10), (50, -10), (50, -65), (-15, -65), (-15, -105), (-110, -105), (-145, -40), (-155, 15))),
    NascarCircuitSpec("daytona_road_course", "Daytona Road Course", "Daytona Beach, FL", "road_courses", "road", 3.610, 14, 15.5, 31.0, 12.0, "31° outer oval / flat infield", "asphalt", 3.0, 70, True, "florida_coast",
        ((-165, 80), (0, 92), (165, 80), (185, 20), (130, -25), (45, -5), (10, -55), (-65, -45), (-95, -90), (-170, -65), (-195, 5))),
    NascarCircuitSpec("road_america", "Road America", "Elkhart Lake, WI", "road_courses", "road", 4.048, 14, 13.5, 4.0, 0.0, "Fast rolling Wisconsin hills", "asphalt", 28.0, 62, False, "midwest_park",
        ((-180, 95), (20, 95), (170, 95), (195, 30), (125, -20), (165, -80), (80, -125), (-20, -110), (-90, -135), (-175, -90), (-135, -35), (-205, 15))),
    NascarCircuitSpec("portland_raceway", "Portland International Raceway", "Portland, OR", "road_courses", "road", 1.967, 12, 13.0, 0.0, 0.0, "Flat technical chicane circuit", "asphalt", 2.0, 75, False, "pocono_mountains",
        ((-135, 55), (0, 55), (135, 55), (155, 10), (100, -45), (15, -35), (-35, -75), (-115, -60), (-150, -10))),
    NascarCircuitSpec("mosport_ctmp", "Canadian Tire Motorsport Park", "Bowmanville, ON, Canada", "road_courses", "road", 2.459, 10, 13.0, 6.0, 0.0, "High-speed elevation sweeps", "asphalt", 30.0, 64, False, "pocono_mountains",
        ((-145, 75), (-10, 80), (115, 75), (155, 15), (105, -55), (15, -85), (-70, -70), (-145, -90), (-175, -25), (-165, 35))),

    # ==================== DIRT OVALS (4) ====================
    NascarCircuitSpec("eldora_speedway", "Eldora Speedway", "New Weston, OH", "dirt_ovals", "dirt_oval", 0.500, 4, 15.0, 24.0, 8.0, "24° high-banked clay dirt", "dirt", 3.2, 150, True, "midwest_park"),
    NascarCircuitSpec("bristol_dirt", "Bristol Dirt (Historic)", "Bristol, TN", "dirt_ovals", "dirt_oval", 0.533, 4, 13.5, 17.5, 5.0, "17.5° clay dirt bowl", "dirt", 1.2, 250, True, "southern_hills"),
    NascarCircuitSpec("knoxville_raceway", "Knoxville Raceway", "Knoxville, IA", "dirt_ovals", "dirt_oval", 0.500, 4, 18.0, 12.0, 4.0, "12° wide dirt half-mile", "dirt", 1.0, 150, True, "midwest_park"),
    NascarCircuitSpec("lucas_oil_speedway", "Lucas Oil Speedway", "Wheatland, MO", "dirt_ovals", "dirt_oval", 0.375, 4, 16.5, 15.0, 4.0, "15° red-clay dirt oval", "dirt", 1.0, 150, True, "southern_hills"),
]


def _smoothstep(edge0: float, edge1: float, x: float) -> float:
    if edge1 <= edge0:
        return 1.0 if x >= edge1 else 0.0
    t = max(0.0, min(1.0, (x - edge0) / (edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)


def _catmull_rom(p0, p1, p2, p3, t: float):
    t2 = t * t
    t3 = t2 * t
    x = 0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3)
    y = 0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
    return (x, y)


# Per-circuit real-world oval geometry parameters so no two NASCAR ovals share a template:
#   (x_scale, y_scale, sq_exp, asym_t12, bulge_amp, bulge_ang_pi, bulge_w, quad_amp)
OVAL_PROFILES: dict[str, tuple[float, float, float, float, float, float, float, float]] = {
    # Superspeedways
    "daytona_speedway":        (1.72, 0.72, 0.88, 1.00, 0.28, 1.50, 0.40, 0.00),
    "talladega_superspeedway": (1.52, 0.86, 0.74, 0.95, 0.36, 1.48, 0.32, 0.00),
    "indianapolis_oval":       (1.62, 0.62, 0.36, 1.00, 0.00, 1.50, 0.30, 0.00),
    "pocono_raceway":          (1.40, 1.08, 0.90, 1.00, 0.00, 1.50, 0.30, 0.00),
    # Intermediates (distinct real-world frontstretch/dogleg/egg/aspect geometry)
    "charlotte_oval":          (1.48, 0.74, 0.70, 0.97, 0.00, 1.50, 0.24, 0.24),
    "texas_motor_speedway":    (1.30, 0.92, 0.56, 0.76, 0.00, 1.50, 0.18, 0.36),
    "atlanta_speedway":        (1.72, 0.64, 0.84, 1.08, 0.00, 1.50, 0.28, 0.16),
    "las_vegas_oval":          (1.50, 0.78, 0.72, 0.88, 0.52, 1.55, 0.22, 0.00),
    "kansas_speedway":         (1.78, 0.62, 0.48, 1.08, 0.34, 1.44, 0.20, 0.00),
    "michigan_speedway":       (1.54, 0.78, 0.84, 0.98, 0.26, 1.50, 0.42, 0.00),
    "auto_club_speedway":      (1.94, 0.54, 0.52, 0.88, 0.14, 1.50, 0.56, 0.00),
    "homestead_miami":         (1.22, 0.96, 1.00, 1.00, 0.00, 1.50, 0.30, 0.00),
    "nashville_superspeedway": (1.80, 0.62, 0.46, 0.92, 0.36, 1.44, 0.20, 0.00),
    "darlington_raceway":      (1.56, 0.78, 0.84, 0.66, 0.00, 1.50, 0.30, 0.00),
    # Short Tracks
    "bristol_motor_speedway":  (1.16, 0.88, 0.98, 1.00, 0.00, 1.50, 0.30, 0.00),
    "martinsville_speedway":   (2.12, 0.46, 0.42, 1.00, 0.00, 1.50, 0.30, 0.00),
    "richmond_raceway":        (1.42, 0.82, 0.88, 0.94, 0.32, 1.50, 0.36, 0.00),
    "iowa_speedway":           (1.66, 0.68, 0.62, 0.90, 0.22, 1.47, 0.26, 0.00),
    "north_wilkesboro":        (1.50, 0.76, 0.76, 0.86, 0.10, 1.50, 0.45, 0.00),
    "phoenix_raceway":         (1.46, 0.76, 0.72, 0.92, 0.34, 0.62, 0.20, 0.00),
    "new_hampshire_oval":      (1.88, 0.54, 0.52, 1.00, 0.00, 1.50, 0.30, 0.00),
    "wwt_raceway_gateway":     (1.86, 0.60, 0.52, 0.74, 0.14, 1.40, 0.20, 0.00),
    "dover_motor_speedway":    (1.48, 0.74, 0.64, 1.00, 0.00, 1.50, 0.30, 0.00),
    # Dirt Ovals
    "eldora_speedway":         (1.38, 0.80, 0.78, 1.00, 0.00, 1.50, 0.30, 0.00),
    "bristol_dirt":            (1.08, 0.96, 0.92, 1.00, 0.00, 1.50, 0.30, 0.00),
    "knoxville_raceway":       (1.76, 0.58, 0.56, 1.00, 0.00, 1.50, 0.30, 0.00),
    "lucas_oil_speedway":      (1.48, 0.74, 0.68, 0.90, 0.14, 1.50, 0.32, 0.00),
}


def generate_nascar_samples(spec: NascarCircuitSpec, n_samples: int = 240) -> list[dict]:
    """Generate accurately scaled, smoothly banked centerline frames in Blender Z-up coordinates."""
    target_len_m = spec.length_miles * 1609.344

    raw_xy: List[Tuple[float, float]] = []
    curv_hint: List[float] = []

    if spec.shape == "road" and len(spec.road_pts) >= 4:
        pts = list(spec.road_pts)
        m = len(pts)
        per = max(6, n_samples // m)
        for i in range(m):
            p0, p1, p2, p3 = pts[(i - 1) % m], pts[i], pts[(i + 1) % m], pts[(i + 2) % m]
            for s in range(per):
                raw_xy.append(_catmull_rom(p0, p1, p2, p3, s / per))
        n = len(raw_xy)
        curv_hint = [0.0] * n
    else:
        prof = OVAL_PROFILES.get(spec.id)
        dense_n = max(800, n_samples * 4)
        dense_xy: List[Tuple[float, float]] = []
        dense_bend: List[float] = []
        for i in range(dense_n):
            ang = (2.0 * math.pi * i) / dense_n
            ca, sa = math.cos(ang), math.sin(ang)

            if spec.shape == "triangle":
                # Pocono Tricky Triangle (3 unequal straights & distinct T1/T2/T3 radii)
                r = 1.0 + 0.28 * math.cos(3.0 * ang) + 0.06 * math.sin(2.0 * ang)
                x, y = 1.40 * r * ca, 1.08 * r * sa
                bend = abs(math.cos(3.0 * ang))
            elif prof is not None:
                xs, ys, sq, asym, b_amp, b_ang_pi, b_w, q_amp = prof
                # C-infinity smooth T1-2 vs T3-4 radius asymmetry (zero step at ca=0)
                side_asym = 1.0 + (asym - 1.0) * ca
                x = xs * math.copysign(abs(ca) ** sq, ca)
                base_y = ys * side_asym * math.copysign(abs(sa) ** max(0.45, sq * 0.92), sa)
                bulge = b_amp * math.exp(-((ang - b_ang_pi * math.pi) / b_w) ** 2) * (1.0 if b_ang_pi < 1.0 else -1.0)
                if q_amp > 0.0:
                    bulge -= q_amp * (
                        math.exp(-((ang - 1.32 * math.pi) / b_w) ** 2)
                        + math.exp(-((ang - 1.68 * math.pi) / b_w) ** 2)
                    )
                y = base_y + bulge
                bend = _smoothstep(0.40, 0.90, abs(ca))
            else:
                x = 1.38 * ca
                y = 0.78 * sa
                bend = _smoothstep(0.45, 0.90, abs(ca))

            dense_xy.append((x, y))
            dense_bend.append(bend)

        # Uniform arc-length resampling (eliminates superellipse quad stretching at straightaways)
        cum = [0.0]
        for i in range(1, dense_n + 1):
            p0 = dense_xy[i - 1]
            p1 = dense_xy[i % dense_n]
            cum.append(cum[-1] + math.hypot(p1[0] - p0[0], p1[1] - p0[1]))
        total_d = max(cum[-1], 1e-6)
        j = 0
        for i in range(n_samples):
            target = (i / n_samples) * total_d
            while j + 1 < dense_n and cum[j + 1] < target:
                j += 1
            seg = max(cum[j + 1] - cum[j], 1e-9)
            t = (target - cum[j]) / seg
            p0 = dense_xy[j]
            p1 = dense_xy[(j + 1) % dense_n]
            b0 = dense_bend[j]
            b1 = dense_bend[(j + 1) % dense_n]
            raw_xy.append((p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t))
            curv_hint.append(b0 + (b1 - b0) * t)

    # Measure raw perimeter and scale EXACTLY to real-world target_len_m
    n = len(raw_xy)
    raw_len = sum(
        math.hypot(raw_xy[(i + 1) % n][0] - raw_xy[i][0], raw_xy[(i + 1) % n][1] - raw_xy[i][1])
        for i in range(n)
    )
    scale = target_len_m / max(raw_len, 1e-6)
    xy = [(x * scale, y * scale) for x, y in raw_xy]

    # Shift so Start/Finish (index 0) is near (0, 0) on front edge, Z = 0.0
    x0, y0 = xy[0]
    xy = [(x - x0, y - y0) for x, y in xy]

    frames: list[dict] = []
    arc = 0.0
    hw = spec.width_m * 0.5
    for i in range(n):
        prev = xy[(i - 1) % n]
        curr = xy[i]
        nxt = xy[(i + 1) % n]
        if i > 0:
            arc += math.hypot(curr[0] - prev[0], curr[1] - prev[1])
        tx = nxt[0] - prev[0]
        ty = nxt[1] - prev[1]
        tlen = max(math.hypot(tx, ty), 1e-6)
        tx /= tlen
        ty /= tlen
        nx, ny = -ty, tx
        p = arc / max(target_len_m, 1.0)
        z = spec.elevation_delta_m * 0.5 * (1.0 - math.cos(2.0 * math.pi * p))
        bank = spec.straight_banking_deg + (spec.max_banking_deg - spec.straight_banking_deg) * curv_hint[i]

        frames.append({
            "x": curr[0],
            "y": curr[1],
            "z": z,
            "s": arc,
            "progress": p,
            "tx": tx,
            "ty": ty,
            "nx": nx,
            "ny": ny,
            "widthLeft": hw,
            "widthRight": hw,
            "camberDeg": 0.0,
            "bankingDeg": round(bank, 2),
            "kerbLeft": spec.category == "road_courses",
            "kerbRight": spec.category == "road_courses",
            "surface": spec.surface,
            "sectorId": 1 if p < 0.333 else (2 if p < 0.666 else 3),
            "drsZoneId": None,
            "source": "parametric_nascar_spec",
        })

    return frames
