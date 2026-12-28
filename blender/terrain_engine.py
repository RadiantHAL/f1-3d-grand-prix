"""Biome-specific surrounding terrain, runoff layers, and Monaco tunnel enclosure."""
from geometry_engine import build_ribbon, make_mesh_object
from banking_engine import lateral_z_offset


def build_runoff_and_terrain(frames: list[dict], runoff: float, biome: str, closed: bool, mats: dict) -> list:
    objs = []
    is_street = biome in ("street_harbour", "night_city")
    if is_street:
        wall_off = max(1.1, min(2.2, runoff))
        # Pure paved street runoff right up to concrete barriers — ZERO grass verges
        objs.append(build_ribbon(frames, lambda f: f["wl"] + wall_off, lambda f: f["wl"] + 0.60, -0.015, 0.0, closed, mats["Track_Runoff_Asphalt"], "Track_Runoff_Asphalt_L", 0.08))
        objs.append(build_ribbon(frames, lambda f: -(f["wr"] + 0.60), lambda f: -(f["wr"] + wall_off), 0.0, -0.015, closed, mats["Track_Runoff_Asphalt"], "Track_Runoff_Asphalt_R", 0.08))
        # Iconic Monaco Tunnel shell over progress 0.45..0.54
        if biome == "street_harbour":
            n = len(frames)
            t_start = int(0.45 * n)
            t_end = int(0.54 * n)
            sub = frames[t_start:t_end]
            if len(sub) >= 2:
                verts, faces, uvs = [], [], []
                for f in sub:
                    wl, wr = f["wl"] + wall_off + 0.35, f["wr"] + wall_off + 0.35
                    zl = f["z"] + lateral_z_offset(wl, f["bank_rad"], f["camber_rad"])
                    zr = f["z"] + lateral_z_offset(-wr, f["bank_rad"], f["camber_rad"])
                    s = f["s"] * 0.1
                    verts.extend([
                        (f["x"] + f["nx"] * wl, f["y"] + f["ny"] * wl, zl),
                        (f["x"] + f["nx"] * wl, f["y"] + f["ny"] * wl, zl + 5.8),
                        (f["x"] - f["nx"] * wr, f["y"] - f["ny"] * wr, zr + 5.8),
                        (f["x"] - f["nx"] * wr, f["y"] - f["ny"] * wr, zr),
                    ])
                    uvs.extend(((s, 0.0), (s, 1.0), (s, 1.0), (s, 0.0)))
                for i in range(len(sub) - 1):
                    a, b = i * 4, (i + 1) * 4
                    faces.extend([(a, b, b + 1, a + 1), (a + 1, b + 1, b + 2, a + 2), (a + 2, b + 2, b + 3, a + 3)])
                objs.append(make_mesh_object("Monaco_Tunnel", verts, faces, mats["Barrier_Wall"], uvs))
        # Outer urban deck well below the asphalt so zero bleed occurs
        objs.append(build_ribbon(frames, lambda f: f["wl"] + wall_off + 55.0, lambda f: f["wl"] + wall_off + 0.2, -1.6, -0.35, closed, mats["Terrain_Base"], "Terrain_Base_L", 0.015))
        objs.append(build_ribbon(frames, lambda f: -(f["wr"] + wall_off + 0.2), lambda f: -(f["wr"] + wall_off + 55.0), -0.35, -1.6, closed, mats["Terrain_Base"], "Terrain_Base_R", 0.015))
    else:
        # Grade-1 layered runoff: asphalt apron -> gravel trap -> grass -> continuous outer terrain
        r1 = max(2.2, runoff * 0.35)
        r2 = max(r1 + 2.0, runoff * 0.72)
        objs.append(build_ribbon(frames, lambda f: f["wl"] + r1, lambda f: f["wl"] + 1.20, -0.02, -0.01, closed, mats["Track_Runoff_Asphalt"], "Track_Runoff_Asphalt_L", 0.08))
        objs.append(build_ribbon(frames, lambda f: -(f["wr"] + 1.20), lambda f: -(f["wr"] + r1), -0.01, -0.02, closed, mats["Track_Runoff_Asphalt"], "Track_Runoff_Asphalt_R", 0.08))
        objs.append(build_ribbon(frames, lambda f: f["wl"] + r2, lambda f: f["wl"] + r1, -0.04, -0.02, closed, mats["Track_Gravel"], "Track_Gravel_L", 0.08))
        objs.append(build_ribbon(frames, lambda f: -(f["wr"] + r1), lambda f: -(f["wr"] + r2), -0.02, -0.04, closed, mats["Track_Gravel"], "Track_Gravel_R", 0.08))
        objs.append(build_ribbon(frames, lambda f: f["wl"] + runoff, lambda f: f["wl"] + r2, -0.08, -0.04, closed, mats["Track_Grass"], "Track_Grass_L", 0.04))
        objs.append(build_ribbon(frames, lambda f: -(f["wr"] + r2), lambda f: -(f["wr"] + runoff), -0.04, -0.08, closed, mats["Track_Grass"], "Track_Grass_R", 0.04))
        # Outer terrain kept strictly lower than barrier base (-0.20 m -> -2.2 m) so green never bleeds onto asphalt
        objs.append(build_ribbon(frames, lambda f: f["wl"] + runoff + 65.0, lambda f: f["wl"] + runoff + 0.1, -2.2, -0.20, closed, mats["Terrain_Base"], "Terrain_Base_L", 0.015))
        objs.append(build_ribbon(frames, lambda f: -(f["wr"] + runoff + 0.1), lambda f: -(f["wr"] + runoff + 65.0), -0.20, -2.2, closed, mats["Terrain_Base"], "Terrain_Base_R", 0.015))
    return [o for o in objs if o is not None]
