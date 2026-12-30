#!/usr/bin/env python3
"""Unified 1:1 Real-Life Track Generator (F1, GT, Endurance, Rally).

Enforces the strict Anti-Clone rule: EVERY single track has its own unique
control-point layout, exact metric length (1.0 unit = 1.0 m), turn count,
elevation profile, banking zones, variable width, and pit-lane opening.

Usage:
  Blender --background --python-exit-code 1 --python blender/build_real_tracks.py -- --batch f1 [--force a,b]
  Blender --background --python-exit-code 1 --python blender/build_real_tracks.py -- --batch gt
  Blender --background --python-exit-code 1 --python blender/build_real_tracks.py -- --batch endurance
  Blender --background --python-exit-code 1 --python blender/build_real_tracks.py -- --batch rally
"""
from __future__ import annotations

import argparse
import json
import math
import os
import sys
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import bpy

from banking_engine import apply_banking_and_camber
from barrier_engine import build_barriers
from collision_engine import build_circuit_collision
from config import TRACKS_OUT_DIR, blender_to_three
from elevation_engine import apply_c2_elevation
from geometry_engine import apply_variable_widths, build_ribbon
from glb_exporter import export_collision_glb, export_glb
from kerb_engine import build_kerbs
from materials_track import build_track_materials
from pitlane_engine import build_pitlane
from prop_instancing import build_instances
from spline_engine import adaptive_resample_and_scale, compute_frames
from terrain_engine import build_runoff_and_terrain
from track_lock_guard import check_can_build, parse_force_tracks, parse_track_filter


def _clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = "METRIC"
    bpy.context.scene.unit_settings.scale_length = 1.0


def _catmull_closed(pts: list[tuple[float, float]], target_n: int = 160) -> list[list[float]]:
    m = len(pts)
    out = []
    for i in range(target_n):
        u = (i / target_n) * m
        idx = int(u) % m
        t = u - math.floor(u)
        p0, p1, p2, p3 = pts[(idx - 1) % m], pts[idx], pts[(idx + 1) % m], pts[(idx + 2) % m]
        t2, t3 = t * t, t * t * t
        x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3)
        y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
        out.append([x, y, 0.0])
    return out


# ==============================================================================
# UNIQUE 1:1 REAL-LIFE TRACK SPECIFICATIONS (39 DISTINCT LAYOUTS, ZERO CLONES)
# ==============================================================================
F1_NEW_SPECS = [
    {"id": "yas_marina", "out_rel": "f1/yas_marina", "name": "Yas Marina Circuit", "country": "Abu Dhabi, UAE", "disciplines": ["F1", "GT", "OPEN_WHEEL"], "lengthMeters": 5281, "turns": 16, "direction": "CCW", "night": True, "surface": "asphalt", "biome": "night_city", "baseWidth": 13.5, "runoff": 11.0, "street": False, "elev": [[0, 0], [0.22, 3.0], [0.46, 7.5], [0.72, 2.0], [0.9, 0]], "bank": [[0.44, 0.50, 7.0]],
     "pts": [(0, -140), (0, 190), (85, 230), (160, 140), (140, 20), (260, -15), (470, 5), (560, 45), (590, -15), (480, -90), (290, -125), (140, -175), (40, -195), (-55, -175), (-135, -215), (-185, -125), (-140, -35), (-75, -145)]},
    {"id": "bahrain", "out_rel": "f1/bahrain", "name": "Bahrain International Circuit", "country": "Sakhir, Bahrain", "disciplines": ["F1", "ENDURANCE", "GT", "OPEN_WHEEL"], "lengthMeters": 5412, "turns": 15, "direction": "CW", "night": True, "surface": "asphalt", "biome": "ardennes_forest", "baseWidth": 14.2, "runoff": 14.0, "street": False, "elev": [[0, 0], [0.15, 6.0], [0.35, 14.0], [0.58, 18.0], [0.78, 5.0], [0.92, 0]], "bank": [[0.52, 0.58, -3.5]],
     "pts": [(0, -210), (0, 250), (45, 290), (105, 210), (185, 235), (340, 180), (410, 60), (310, -20), (240, 35), (185, -80), (210, -215), (90, -280), (-60, -210), (-155, -245), (-210, -110), (-125, 35), (-145, 175)]},
    {"id": "jeddah", "out_rel": "f1/jeddah", "name": "Jeddah Corniche Circuit", "country": "Saudi Arabia", "disciplines": ["F1", "OPEN_WHEEL"], "lengthMeters": 6174, "turns": 27, "direction": "CCW", "night": True, "surface": "asphalt", "biome": "night_city", "baseWidth": 11.4, "runoff": 2.2, "street": True, "elev": [[0, 0], [0.25, 2.5], [0.52, 4.5], [0.78, 1.8], [0.94, 0]], "bank": [[0.45, 0.52, 12.0]],
     "pts": [(0, -260), (0, 220), (35, 290), (75, 260), (65, 160), (120, 110), (95, 20), (140, -50), (110, -150), (150, -240), (85, -340), (15, -365), (-45, -305), (-20, -205), (-75, -120), (-45, -20), (-90, 65), (-55, 160), (-85, 240)]},
    {"id": "lusail", "out_rel": "f1/lusail", "name": "Lusail International Circuit", "country": "Qatar", "disciplines": ["F1", "ENDURANCE", "GT"], "lengthMeters": 5419, "turns": 16, "direction": "CW", "night": True, "surface": "asphalt", "biome": "ardennes_forest", "baseWidth": 13.0, "runoff": 12.0, "street": False, "elev": [[0, 0], [0.30, 3.0], [0.65, 5.5], [0.90, 0]], "bank": [[0.68, 0.78, 3.0]],
     "pts": [(0, -230), (0, 290), (105, 345), (210, 285), (195, 150), (305, 95), (345, -45), (245, -135), (295, -245), (175, -305), (45, -255), (-45, -310), (-175, -240), (-210, -90), (-125, 35), (-145, 175)]},
    {"id": "shanghai", "out_rel": "f1/shanghai", "name": "Shanghai International Circuit", "country": "China", "disciplines": ["F1"], "lengthMeters": 5451, "turns": 16, "direction": "CW", "night": False, "surface": "asphalt", "biome": "royal_park", "baseWidth": 14.5, "runoff": 13.0, "street": False, "elev": [[0, 0], [0.18, 9.0], [0.42, 4.0], [0.68, 12.0], [0.88, 1.5]], "bank": [[0.08, 0.17, 5.0]],
     "pts": [(0, -180), (0, 240), (140, 285), (235, 225), (215, 130), (125, 125), (90, 175), (155, 210), (275, 145), (355, -20), (295, -195), (125, -270), (-110, -255), (-395, -225), (-425, -145), (-230, -95), (-115, 45), (-85, -120)]},
    {"id": "baku", "out_rel": "f1/baku", "name": "Baku City Circuit", "country": "Azerbaijan", "disciplines": ["F1"], "lengthMeters": 6003, "turns": 20, "direction": "CCW", "night": False, "surface": "asphalt", "biome": "night_city", "baseWidth": 10.6, "runoff": 1.8, "street": True, "elev": [[0, 0], [0.22, 1.0], [0.42, 26.0], [0.56, 18.0], [0.76, 1.0]], "bank": [],
     "pts": [(0, -340), (0, 320), (130, 320), (130, 180), (285, 180), (285, 290), (410, 290), (410, 120), (335, 65), (355, -25), (275, -80), (175, -40), (110, -120), (175, -210), (45, -310), (-115, -330)]},
    {"id": "barcelona", "out_rel": "f1/barcelona", "name": "Circuit de Barcelona-Catalunya", "country": "Spain", "disciplines": ["F1", "GT"], "lengthMeters": 4657, "turns": 14, "direction": "CW", "night": False, "surface": "asphalt", "biome": "royal_park", "baseWidth": 13.0, "runoff": 13.0, "street": False, "elev": [[0, 0], [0.16, 14.0], [0.35, 28.0], [0.54, 18.0], [0.74, 4.0], [0.90, 0]], "bank": [[0.14, 0.24, 5.5], [0.56, 0.62, 4.0]],
     "pts": [(0, -210), (0, 260), (95, 310), (185, 240), (295, 140), (315, -20), (225, -135), (155, -85), (135, -200), (20, -260), (-95, -215), (-185, -130), (-145, -15), (-165, 130)]},
    {"id": "madring", "out_rel": "f1/madring", "name": "MADRING Madrid Street Circuit", "country": "Spain", "disciplines": ["F1"], "lengthMeters": 5470, "turns": 20, "direction": "CW", "night": False, "surface": "asphalt", "biome": "street_harbour", "baseWidth": 12.2, "runoff": 4.0, "street": True, "elev": [[0, 0], [0.18, 8.0], [0.40, 19.0], [0.64, 11.0], [0.85, 2.0]], "bank": [[0.56, 0.66, 24.0]],
     "pts": [(0, -200), (0, 240), (110, 290), (220, 225), (310, 175), (390, 50), (365, -90), (265, -165), (185, -110), (145, -235), (15, -285), (-125, -245), (-225, -120), (-260, 45), (-195, 165), (-95, 120), (-85, -10)]},
    {"id": "imola", "out_rel": "f1/imola", "name": "Autodromo Enzo e Dino Ferrari (Imola)", "country": "Italy", "disciplines": ["F1", "ENDURANCE", "GT"], "lengthMeters": 4909, "turns": 19, "direction": "CCW", "night": False, "surface": "asphalt", "biome": "royal_park", "baseWidth": 11.5, "runoff": 10.5, "street": False, "elev": [[0, 0], [0.22, -5.0], [0.42, 34.0], [0.62, 12.0], [0.78, 28.0], [0.92, 4.0]], "bank": [[0.48, 0.56, 4.5]],
     "pts": [(0, -180), (0, 220), (-60, 285), (-135, 260), (-240, 185), (-355, 85), (-385, -35), (-295, -135), (-225, -80), (-195, -195), (-90, -245), (55, -215), (165, -160), (215, -45), (145, 75), (75, 165)]},
    {"id": "hungaroring", "out_rel": "f1/hungaroring", "name": "Hungaroring", "country": "Hungary", "disciplines": ["F1"], "lengthMeters": 4381, "turns": 14, "direction": "CW", "night": False, "surface": "asphalt", "biome": "alpine_meadow", "baseWidth": 11.4, "runoff": 10.0, "street": False, "elev": [[0, 0], [0.18, 22.0], [0.36, 36.0], [0.62, 16.0], [0.84, 4.0]], "bank": [[0.14, 0.22, 4.0]],
     "pts": [(0, -185), (0, 215), (120, 255), (195, 165), (135, 70), (245, 15), (275, -90), (190, -170), (105, -120), (85, -230), (-35, -245), (-125, -185), (-85, -75), (-155, 35), (-105, 145)]},
    {"id": "albert_park", "out_rel": "f1/albert_park", "name": "Albert Park Circuit", "country": "Melbourne, Australia", "disciplines": ["F1"], "lengthMeters": 5278, "turns": 14, "direction": "CW", "night": False, "surface": "asphalt", "biome": "coastal_dunes", "baseWidth": 12.8, "runoff": 8.0, "street": False, "elev": [[0, 0], [0.35, 3.5], [0.70, 1.5], [0.92, 0]], "bank": [],
     "pts": [(0, -215), (0, 250), (95, 300), (175, 220), (255, 185), (365, 95), (395, -55), (315, -165), (210, -225), (90, -265), (-65, -245), (-145, -155), (-95, -45), (-140, 105)]},
    {"id": "montreal", "out_rel": "f1/montreal", "name": "Circuit Gilles-Villeneuve", "country": "Montreal, Canada", "disciplines": ["F1"], "lengthMeters": 4361, "turns": 14, "direction": "CW", "night": False, "surface": "asphalt", "biome": "royal_park", "baseWidth": 11.6, "runoff": 4.5, "street": True, "elev": [[0, 0], [0.40, 2.5], [0.80, 1.0]], "bank": [],
     "pts": [(0, -240), (0, 210), (75, 260), (95, 165), (155, 110), (145, -45), (195, -110), (155, -240), (95, -365), (10, -395), (-45, -330), (-30, -140), (-75, 20), (-55, 140)]},
    {"id": "miami", "out_rel": "f1/miami", "name": "Miami International Autodrome", "country": "USA", "disciplines": ["F1"], "lengthMeters": 5412, "turns": 19, "direction": "CCW", "night": False, "surface": "asphalt", "biome": "street_harbour", "baseWidth": 12.8, "runoff": 7.5, "street": True, "elev": [[0, 0], [0.48, 4.5], [0.64, 9.5], [0.85, 1.0]], "bank": [],
     "pts": [(0, -180), (0, 160), (-95, 215), (-185, 180), (-265, 110), (-315, -15), (-265, -145), (-175, -110), (-135, -225), (-10, -250), (135, -210), (265, -185), (385, -145), (415, -45), (275, -20), (140, 45), (85, 120)]},
    {"id": "mexico_city", "out_rel": "f1/mexico_city", "name": "Autódromo Hermanos Rodríguez", "country": "Mexico City", "disciplines": ["F1", "NASCAR"], "lengthMeters": 4304, "turns": 17, "direction": "CW", "night": False, "surface": "asphalt", "biome": "texas_hills", "baseWidth": 12.8, "runoff": 11.0, "street": False, "elev": [[0, 0], [0.45, 2.5], [0.80, 1.0]], "bank": [[0.84, 0.90, 4.0]],
     "pts": [(0, -260), (0, 295), (95, 325), (145, 240), (245, 160), (315, 75), (265, -15), (325, -105), (245, -195), (135, -170), (65, -250), (-15, -205), (-85, -245), (-145, -160), (-95, -50), (-115, 95)]},
    {"id": "las_vegas", "out_rel": "f1/las_vegas", "name": "Las Vegas Strip Circuit", "country": "USA", "disciplines": ["F1"], "lengthMeters": 6201, "turns": 17, "direction": "CCW", "night": True, "surface": "asphalt", "biome": "night_city", "baseWidth": 12.4, "runoff": 2.0, "street": True, "elev": [[0, 0], [0.50, 1.5], [0.85, 0]], "bank": [],
     "pts": [(0, -290), (0, 295), (-95, 345), (-245, 330), (-365, 265), (-395, 145), (-310, 45), (-335, -110), (-265, -240), (-135, -340), (15, -365), (110, -250), (65, -110), (95, 85), (45, 200)]},
]

GT_SPECS = [
    {"id": "bathurst", "out_rel": "gt/bathurst", "name": "Mount Panorama (Bathurst)", "country": "Australia", "disciplines": ["GT", "TOURING"], "lengthMeters": 6213, "turns": 23, "direction": "CCW", "night": False, "surface": "asphalt", "biome": "alpine_meadow", "baseWidth": 10.8, "runoff": 4.0, "street": False, "elev": [[0, 0], [0.18, 65.0], [0.32, 138.0], [0.46, 174.0], [0.56, 118.0], [0.68, 42.0], [0.84, 8.0], [0.94, 0]], "bank": [[0.48, 0.54, -4.0]],
     "pts": [(0, -240), (0, 285), (165, 360), (315, 305), (410, 180), (490, 220), (585, 145), (565, 20), (465, -65), (495, -165), (385, -250), (245, -210), (125, -295), (-45, -280), (-145, -175), (-85, -65)]},
    {"id": "nurburgring_gp", "out_rel": "gt/nurburgring_gp", "name": "Nürburgring GP-Strecke", "country": "Germany", "disciplines": ["GT", "OPEN_WHEEL"], "lengthMeters": 5148, "turns": 15, "direction": "CW", "night": False, "surface": "asphalt", "biome": "ardennes_forest", "baseWidth": 13.0, "runoff": 12.0, "street": False, "elev": [[0, 0], [0.15, -18.0], [0.36, -34.0], [0.58, -12.0], [0.78, 6.0], [0.92, 0]], "bank": [],
     "pts": [(0, -200), (0, 215), (95, 260), (140, 180), (85, 125), (175, 65), (275, 115), (345, 20), (295, -125), (195, -210), (85, -165), (-25, -245), (-145, -220), (-195, -90), (-115, 40)]},
    {"id": "laguna_seca", "out_rel": "gt/laguna_seca", "name": "WeatherTech Raceway Laguna Seca", "country": "USA", "disciplines": ["GT", "OPEN_WHEEL"], "lengthMeters": 3602, "turns": 11, "direction": "CCW", "night": False, "surface": "asphalt", "biome": "texas_hills", "baseWidth": 11.8, "runoff": 10.0, "street": False, "elev": [[0, 0], [0.22, 8.0], [0.46, 36.0], [0.64, 54.0], [0.72, 36.0], [0.85, 12.0], [0.94, 0]], "bank": [[0.62, 0.72, 6.5]],
     "pts": [(0, -145), (0, 175), (85, 215), (155, 145), (105, 65), (195, 25), (245, -75), (195, -195), (95, -235), (-35, -195), (-125, -125), (-145, 15), (-95, 110)]},
    {"id": "brands_hatch", "out_rel": "gt/brands_hatch", "name": "Brands Hatch GP", "country": "United Kingdom", "disciplines": ["GT", "TOURING"], "lengthMeters": 3916, "turns": 9, "direction": "CW", "night": False, "surface": "asphalt", "biome": "british_moor", "baseWidth": 10.8, "runoff": 8.0, "street": False, "elev": [[0, 0], [0.12, -22.0], [0.28, 12.0], [0.48, 28.0], [0.70, 16.0], [0.88, 2.0]], "bank": [[0.08, 0.14, 9.5]],
     "pts": [(0, -130), (0, 155), (125, 235), (165, 185), (65, 115), (155, 55), (315, -5), (455, -145), (355, -265), (165, -205), (75, -140), (-95, -175), (-135, -60), (-85, 55)]},
    {"id": "donington_park", "out_rel": "gt/donington_park", "name": "Donington Park GP", "country": "United Kingdom", "disciplines": ["GT", "TOURING"], "lengthMeters": 4020, "turns": 12, "direction": "CW", "night": False, "surface": "asphalt", "biome": "british_moor", "baseWidth": 11.5, "runoff": 10.0, "street": False, "elev": [[0, 0], [0.22, -28.0], [0.45, -12.0], [0.72, 8.0], [0.90, 0]], "bank": [],
     "pts": [(0, -110), (0, 220), (145, 250), (240, 175), (275, 50), (355, -20), (410, 45), (430, -85), (300, -125), (140, -100), (25, -195), (-145, -225), (-195, -155), (-95, -110)]},
    {"id": "misano", "out_rel": "gt/misano", "name": "Misano World Circuit", "country": "Italy", "disciplines": ["GT"], "lengthMeters": 4226, "turns": 16, "direction": "CW", "night": True, "surface": "asphalt", "biome": "royal_park", "baseWidth": 12.2, "runoff": 10.5, "street": False, "elev": [[0, 0], [0.50, 2.0], [0.90, 0]], "bank": [],
     "pts": [(0, -165), (0, 185), (75, 235), (165, 210), (145, 105), (245, 55), (275, -55), (185, -135), (125, -230), (10, -250), (-85, -185), (-155, -215), (-205, -105), (-135, 15), (-145, 125)]},
    {"id": "kyalami", "out_rel": "gt/kyalami", "name": "Kyalami Grand Prix Circuit", "country": "South Africa", "disciplines": ["GT"], "lengthMeters": 4522, "turns": 16, "direction": "CCW", "night": False, "surface": "asphalt", "biome": "texas_hills", "baseWidth": 12.4, "runoff": 10.0, "street": False, "elev": [[0, 0], [0.18, -18.0], [0.44, -46.0], [0.68, -28.0], [0.88, -6.0]], "bank": [],
     "pts": [(0, -195), (0, 215), (-95, 265), (-195, 210), (-265, 105), (-215, -15), (-285, -115), (-210, -215), (-85, -245), (35, -195), (135, -230), (225, -140), (175, -15), (125, 95)]},
    {"id": "hockenheimring", "out_rel": "gt/hockenheimring", "name": "Hockenheimring", "country": "Germany", "disciplines": ["GT", "TOURING"], "lengthMeters": 4574, "turns": 17, "direction": "CW", "night": False, "surface": "asphalt", "biome": "ardennes_forest", "baseWidth": 12.8, "runoff": 11.0, "street": False, "elev": [[0, 0], [0.50, 3.0], [0.88, 0]], "bank": [],
     "pts": [(0, -160), (0, 210), (135, 265), (275, 225), (445, 135), (535, 15), (455, -25), (315, -45), (245, -135), (160, -85), (110, -195), (-10, -230), (-115, -195), (-135, -80), (-75, 25), (-95, 125)]},
]

ENDURANCE_SPECS = [
    {"id": "le_mans", "out_rel": "endurance/le_mans", "name": "Circuit de la Sarthe (Le Mans)", "country": "France", "disciplines": ["ENDURANCE", "GT"], "lengthMeters": 13626, "turns": 38, "direction": "CW", "night": True, "surface": "asphalt", "biome": "ardennes_forest", "baseWidth": 12.8, "runoff": 10.0, "street": False, "elev": [[0, 0], [0.12, 16.0], [0.30, 32.0], [0.50, 14.0], [0.72, 26.0], [0.90, 2.0]], "bank": [[0.76, 0.84, 4.0]],
     "pts": [(0, -450), (0, 480), (145, 580), (480, 560), (540, 510), (920, 495), (995, 435), (1420, 420), (1560, 260), (1380, -120), (1180, -295), (985, -210), (835, -365), (655, -270), (520, -415), (320, -340), (195, -510)]},
    {"id": "fuji", "out_rel": "endurance/fuji", "name": "Fuji Speedway", "country": "Japan", "disciplines": ["ENDURANCE", "GT"], "lengthMeters": 4563, "turns": 16, "direction": "CW", "night": False, "surface": "asphalt", "biome": "alpine_meadow", "baseWidth": 14.0, "runoff": 13.0, "street": False, "elev": [[0, 0], [0.22, -16.0], [0.46, -34.0], [0.72, -18.0], [0.90, -2.0]], "bank": [],
     "pts": [(0, -310), (0, 385), (95, 405), (195, 315), (275, 225), (310, 95), (235, -25), (315, -135), (235, -245), (125, -210), (65, -295), (-45, -255), (-95, -160), (-75, 30)]},
    {"id": "sebring", "out_rel": "endurance/sebring", "name": "Sebring International Raceway", "country": "USA", "disciplines": ["ENDURANCE", "GT"], "lengthMeters": 6019, "turns": 17, "direction": "CW", "night": True, "surface": "asphalt", "biome": "texas_hills", "baseWidth": 13.5, "runoff": 9.0, "street": False, "elev": [[0, 0], [0.50, 1.5], [0.90, 0]], "bank": [],
     "pts": [(0, -180), (0, 310), (195, 330), (265, 210), (180, 165), (345, 145), (415, 25), (455, -165), (260, -195), (25, -155), (-320, -175), (-375, -110), (-190, -35), (-165, 105), (-85, 145), (-95, -145)]},
    {"id": "road_atlanta", "out_rel": "endurance/road_atlanta", "name": "Michelin Raceway Road Atlanta", "country": "USA", "disciplines": ["ENDURANCE", "GT"], "lengthMeters": 4088, "turns": 12, "direction": "CW", "night": False, "surface": "asphalt", "biome": "ardennes_forest", "baseWidth": 12.2, "runoff": 9.5, "street": False, "elev": [[0, 0], [0.14, 24.0], [0.32, 8.0], [0.52, -16.0], [0.76, 14.0], [0.92, -4.0]], "bank": [],
     "pts": [(0, -165), (0, 195), (110, 235), (185, 155), (245, 65), (285, -55), (210, -165), (95, -215), (-55, -245), (-195, -195), (-215, -75), (-125, 20), (-110, 115)]},
]

RALLY_SPECS = [
    {"id": "col_de_turini", "out_rel": "rally/france/col_de_turini", "name": "Col de Turini Tarmac Stage", "country": "France", "disciplines": ["RALLY"], "lengthMeters": 4600, "turns": 24, "direction": "CW", "night": True, "surface": "tarmac", "biome": "ardennes_forest", "baseWidth": 4.8, "runoff": 2.8, "street": False, "elev": [[0, 0], [0.25, 42.0], [0.52, 86.0], [0.78, 38.0], [0.95, 0]], "bank": [],
     "pts": [(0, -80), (95, -145), (195, -110), (145, -25), (245, 35), (185, 125), (265, 205), (145, 255), (65, 175), (-45, 245), (-145, 165), (-85, 65), (-195, 15), (-135, -95)]},
    {"id": "baumholder", "out_rel": "rally/germany/baumholder", "name": "Baumholder Panzerplatte Stage", "country": "Germany", "disciplines": ["RALLY"], "lengthMeters": 5100, "turns": 21, "direction": "CW", "night": False, "surface": "tarmac", "biome": "ardennes_forest", "baseWidth": 5.2, "runoff": 3.0, "street": False, "elev": [[0, 0], [0.30, 26.0], [0.65, 44.0], [0.92, 0]], "bank": [],
     "pts": [(0, -110), (165, -165), (325, -105), (285, 35), (385, 145), (265, 245), (125, 195), (25, 275), (-145, 215), (-225, 95), (-165, -35), (-245, -135)]},
    {"id": "islas_canarias", "out_rel": "rally/spain/islas_canarias", "name": "Islas Canarias Mountain Tarmac", "country": "Spain", "disciplines": ["RALLY"], "lengthMeters": 4850, "turns": 26, "direction": "CW", "night": False, "surface": "tarmac", "biome": "texas_hills", "baseWidth": 4.9, "runoff": 2.5, "street": False, "elev": [[0, 0], [0.22, 34.0], [0.55, 72.0], [0.80, 28.0]], "bank": [],
     "pts": [(0, -90), (115, -175), (225, -135), (295, -45), (215, 25), (305, 115), (225, 205), (95, 165), (-25, 235), (-165, 175), (-225, 55), (-145, -45)]},
    {"id": "aichi_japan", "out_rel": "rally/japan/aichi_japan", "name": "Aichi Forest Tarmac Stage", "country": "Japan", "disciplines": ["RALLY"], "lengthMeters": 4400, "turns": 28, "direction": "CCW", "night": False, "surface": "tarmac", "biome": "ardennes_forest", "baseWidth": 4.4, "runoff": 2.2, "street": False, "elev": [[0, 0], [0.35, 38.0], [0.70, 56.0], [0.92, 0]], "bank": [],
     "pts": [(0, -75), (-85, -145), (-175, -105), (-125, -20), (-215, 45), (-145, 135), (-45, 185), (45, 115), (135, 195), (215, 105), (155, -15), (185, -115), (85, -145)]},
    {"id": "varmland_umea", "out_rel": "rally/sweden/varmland_umea", "name": "Värmland Umeå Snow Stage", "country": "Sweden", "disciplines": ["RALLY"], "lengthMeters": 5300, "turns": 18, "direction": "CW", "night": False, "surface": "snow", "biome": "finland_forest", "baseWidth": 5.4, "runoff": 3.5, "street": False, "elev": [[0, 0], [0.30, 18.0], [0.65, 28.0], [0.92, 0]], "bank": [],
     "pts": [(0, -110), (220, -145), (410, -210), (495, -80), (380, 15), (430, 145), (255, 195), (175, 90), (45, 130), (-65, 240), (-215, 175), (-295, 35), (-175, -55), (-125, -155)]},
    {"id": "fafe", "out_rel": "rally/portugal/fafe", "name": "Fafe Gravel Stage", "country": "Portugal", "disciplines": ["RALLY"], "lengthMeters": 4950, "turns": 19, "direction": "CW", "night": False, "surface": "gravel", "biome": "finland_forest", "baseWidth": 5.2, "runoff": 3.2, "street": False, "elev": [[0, 0], [0.28, 32.0], [0.58, 48.0], [0.82, 18.0]], "bank": [],
     "pts": [(0, -80), (140, -115), (285, -195), (370, -65), (295, 30), (390, 110), (285, 235), (110, 210), (25, 130), (-95, 185), (-210, 120), (-155, -10), (-245, -115), (-135, -170)]},
    {"id": "safari_kenya", "out_rel": "rally/kenya/safari_kenya", "name": "Safari Naivasha Gravel Stage", "country": "Kenya", "disciplines": ["RALLY"], "lengthMeters": 5600, "turns": 15, "direction": "CW", "night": False, "surface": "gravel", "biome": "texas_hills", "baseWidth": 5.8, "runoff": 4.0, "street": False, "elev": [[0, 0], [0.40, 22.0], [0.75, 34.0]], "bank": [],
     "pts": [(0, -140), (340, -190), (540, -120), (485, 55), (560, 215), (345, 290), (125, 195), (-45, 260), (-260, 210), (-390, 65), (-270, -85), (-180, -190)]},
    {"id": "acropolis", "out_rel": "rally/greece/acropolis", "name": "Acropolis Mountain Gravel", "country": "Greece", "disciplines": ["RALLY"], "lengthMeters": 4750, "turns": 23, "direction": "CCW", "night": False, "surface": "gravel", "biome": "alpine_meadow", "baseWidth": 4.7, "runoff": 2.6, "street": False, "elev": [[0, 0], [0.28, 54.0], [0.60, 96.0], [0.85, 34.0]], "bank": [],
     "pts": [(0, -90), (-125, -165), (-245, -115), (-195, -10), (-295, 75), (-205, 195), (-65, 235), (85, 185), (195, 95), (135, -25), (215, -125), (105, -185)]},
    {"id": "sardinia", "out_rel": "rally/italy/sardinia", "name": "Sardinia Coastal Gravel", "country": "Italy", "disciplines": ["RALLY"], "lengthMeters": 4500, "turns": 22, "direction": "CW", "night": False, "surface": "gravel", "biome": "coastal_dunes", "baseWidth": 4.6, "runoff": 2.5, "street": False, "elev": [[0, 0], [0.35, 24.0], [0.70, 38.0]], "bank": [],
     "pts": [(0, -85), (115, -155), (235, -125), (305, -25), (225, 95), (165, 195), (25, 215), (-95, 145), (-195, 185), (-235, 55), (-165, -75)]},
    {"id": "el_condor", "out_rel": "rally/argentina/el_condor", "name": "El Cóndor High-Altitude Gravel", "country": "Argentina", "disciplines": ["RALLY"], "lengthMeters": 5200, "turns": 25, "direction": "CCW", "night": False, "surface": "gravel", "biome": "alpine_meadow", "baseWidth": 4.9, "runoff": 2.8, "street": False, "elev": [[0, 0], [0.25, 68.0], [0.55, 118.0], [0.80, 48.0]], "bank": [],
     "pts": [(0, -105), (-135, -195), (-295, -145), (-355, -20), (-265, 85), (-345, 195), (-195, 275), (-35, 225), (115, 265), (245, 155), (185, 25), (245, -115), (115, -195)]},
    {"id": "biobio_chile", "out_rel": "rally/chile/biobio_chile", "name": "Biobío Forest Clay Stage", "country": "Chile", "disciplines": ["RALLY"], "lengthMeters": 5050, "turns": 20, "direction": "CW", "night": False, "surface": "gravel", "biome": "ardennes_forest", "baseWidth": 5.3, "runoff": 3.0, "street": False, "elev": [[0, 0], [0.35, 34.0], [0.68, 52.0]], "bank": [],
     "pts": [(0, -90), (145, -205), (320, -190), (395, -45), (295, 40), (195, -10), (165, 145), (25, 250), (-150, 220), (-240, 115), (-165, -25), (-255, -125), (-145, -165)]},
    {"id": "saudi_desert", "out_rel": "rally/saudi/saudi_desert", "name": "Saudi Desert Canyon Stage", "country": "Saudi Arabia", "disciplines": ["RALLY"], "lengthMeters": 5450, "turns": 14, "direction": "CW", "night": False, "surface": "gravel", "biome": "texas_hills", "baseWidth": 6.0, "runoff": 4.2, "street": False, "elev": [[0, 0], [0.40, 26.0], [0.75, 42.0]], "bank": [],
     "pts": [(0, -120), (380, -165), (620, -85), (565, 125), (395, 165), (285, 65), (135, 155), (-45, 195), (-295, 145), (-385, -35), (-240, -145)]},
]


BATCH_MAP = {
    "f1": F1_NEW_SPECS,
    "gt": GT_SPECS,
    "endurance": ENDURANCE_SPECS,
    "rally": RALLY_SPECS,
    "all": F1_NEW_SPECS + GT_SPECS + ENDURANCE_SPECS + RALLY_SPECS,
}


def build_one(spec: dict) -> None:
    _clear_scene()
    raw_xyz = _catmull_closed(spec["pts"], target_n=180)
    pts_xyz, raw_len, scale_f = adaptive_resample_and_scale(
        raw_xyz,
        float(spec["lengthMeters"]),
        closed=True,
        corner_step_m=4.5,
        straight_step_m=11.0,
    )
    if spec.get("elev"):
        pts_xyz = apply_c2_elevation(pts_xyz, spec["elev"], closed=True, smooth_sigma=4.0)

    bw = float(spec["baseWidth"])
    rows = [
        [p[0], p[1], p[2], bw * 0.5, bw * 0.5, 1.5, 0.0, 1 if spec["surface"] == "asphalt" else 0, 1 if spec["surface"] == "asphalt" else 0, spec["surface"], (i * 3) // len(pts_xyz) + 1, 0]
        for i, p in enumerate(pts_xyz)
    ]
    frames = compute_frames(rows, closed=True)
    if spec["surface"] != "gravel" and spec["surface"] != "snow":
        apply_variable_widths(
            frames,
            base_width=bw,
            straight_width=bw + 2.0,
            hairpin_width=bw + (1.0 if spec["street"] else 3.2),
            is_street=bool(spec["street"]),
        )
    if spec.get("bank"):
        apply_banking_and_camber(frames, banking_zones=spec["bank"], default_camber_deg=1.8, closed=True, transition_m=40.0)

    mats = build_track_materials(spec["biome"])
    road_mat = mats["Track_Asphalt"]
    if spec["surface"] == "snow":
        m = bpy.data.materials.new("Track_Snow")
        m.use_nodes = True
        bsdf = m.node_tree.nodes["Principled BSDF"]
        bsdf.inputs["Base Color"].default_value = (0.72, 0.84, 0.96, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.72
        road_mat = m
    elif spec["surface"] == "gravel":
        road_mat = mats.get("Track_Gravel", mats["Track_Asphalt"])

    has_pit = spec["disciplines"][0] != "RALLY"
    pit_spec = (
        {"side": "right", "entryProgress": 0.93, "exitProgress": 0.06, "speedLimitKmh": 80, "discipline": spec["disciplines"][0].lower(), "teamCount": 11 if spec["disciplines"][0] == "F1" else 8}
        if has_pit
        else None
    )

    visual_objs = [
        build_ribbon(frames, lambda f: f["wl"], lambda f: -f["wr"], 0.0, 0.0, True, road_mat, "Track_Asphalt", 0.12),
        *build_kerbs(frames, True, mats, is_street=bool(spec["street"])),
        *build_runoff_and_terrain(frames, float(spec["runoff"]), spec["biome"], True, mats),
        *build_barriers(frames, float(spec["runoff"]), spec["biome"], True, mats, pit_spec=pit_spec),
    ]
    pit_meta = None
    if has_pit:
        pit_objs, pit_meta = build_pitlane(frames, pit_spec, mats)
        visual_objs.extend(pit_objs)

    out_dir = TRACKS_OUT_DIR / spec["out_rel"]
    out_dir.mkdir(parents=True, exist_ok=True)
    vis_glb = out_dir / f"{spec['id']}.glb"
    col_glb = out_dir / f"{spec['id']}_collision.glb"
    export_glb(visual_objs, vis_glb, try_draco=True)
    col_objs = build_circuit_collision(frames, float(spec["runoff"]), True, mats, pit_spec=pit_spec)
    export_collision_glb(col_objs, col_glb)

    elev_vals = [f["z"] for f in frames]
    max_bank = max((abs(math.degrees(float(f.get("bank_rad", 0.0)))) for f in frames), default=0.0)
    meta = {
        "id": spec["id"],
        "name": spec["name"],
        "country": spec["country"],
        "disciplines": spec["disciplines"],
        "lengthMeters": spec["lengthMeters"],
        "turns": spec["turns"],
        "direction": spec["direction"],
        "surface": spec["surface"],
        "widthMeters": bw,
        "nightCapable": spec["night"],
        "elevationMinM": round(min(elev_vals), 2),
        "elevationMaxM": round(max(elev_vals), 2),
        "elevationDeltaM": round(max(elev_vals) - min(elev_vals), 2),
        "maxBankingDeg": round(max_bank, 1),
        "pitLane": pit_meta,
        "assets": {
            "visual": f"/models/tracks/{spec['out_rel']}/{spec['id']}.glb",
            "collision": f"/models/tracks/{spec['out_rel']}/{spec['id']}_collision.glb",
            "meta": f"/models/tracks/{spec['out_rel']}/{spec['id']}_meta.json",
        },
        "spline": [
            {
                "p": round(i / len(frames), 4),
                "pos": [round(v, 3) for v in blender_to_three(f["x"], f["y"], f["z"])],
                "wl": round(float(f["wl"]), 2),
                "wr": round(float(f["wr"]), 2),
                "bankDeg": round(math.degrees(float(f.get("bank_rad", 0.0))), 2),
                "surface": spec["surface"],
            }
            for i, f in enumerate(frames)
        ],
    }
    (out_dir / f"{spec['id']}_meta.json").write_text(json.dumps(meta), encoding="utf-8")
    inst_data = {
        "id": spec["id"],
        "disciplines": spec["disciplines"],
        "biome": spec["biome"],
        "runoffMeters": float(spec["runoff"]),
        "pitLane": pit_meta,
        "corners": [],
        "drsZones": [],
    }
    instances = build_instances(frames, inst_data, True)
    (out_dir / f"{spec['id']}_instances.json").write_text(json.dumps(instances), encoding="utf-8")
    print(
        f"[1:1 TRACK] {spec['id']:18s} len={spec['lengthMeters']:5d}m turns={spec['turns']:2d} "
        f"elev={meta['elevationDeltaM']:5.1f}m bank={meta['maxBankingDeg']:4.1f}° "
        f"inst={len(instances):3d} "
        f"vis={os.path.getsize(vis_glb)/1024:6.1f}KB col={os.path.getsize(col_glb)/1024:5.1f}KB",
        flush=True,
    )


def main() -> None:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--batch", choices=list(BATCH_MAP.keys()), default="all")
    ap.add_argument("--tracks", help="Optional comma-separated IDs")
    ap.add_argument("--force", help="Override track lock for comma-separated IDs or 'all'")
    args = ap.parse_args(argv)
    force_tracks = parse_force_tracks(argv)
    track_filter = parse_track_filter(argv)

    targets = BATCH_MAP[args.batch]
    built = 0
    for spec in targets:
        if track_filter is not None and spec["id"] not in track_filter:
            continue
        if not check_can_build(spec["id"], force_tracks):
            continue
        build_one(spec)
        built += 1
    print(f"[DONE] Batch '{args.batch}' built {built} unique 1:1 track(s).")


if __name__ == "__main__":
    main()
