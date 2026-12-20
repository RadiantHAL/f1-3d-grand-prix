"""Biome-specific surrounding terrain, runoff areas, and Monaco tunnel enclosure."""
from geometry_engine import build_ribbon, make_mesh_object


def build_runoff_and_terrain(frames: list[dict], runoff: float, biome: str, closed: bool, mats: dict) -> list:
    objs = []
    if biome == "street_harbour":
        objs.append(build_ribbon(frames, lambda f: f["wl"] + runoff, lambda f: f["wl"] + 0.95, -0.02, 0.0, closed, mats["Track_Runoff_Asphalt"], "Track_Runoff_Asphalt", 0.08))
        objs.append(build_ribbon(frames, lambda f: -(f["wr"] + 0.95), lambda f: -(f["wr"] + runoff), 0.0, -0.02, closed, mats["Track_Runoff_Asphalt"], "Track_Runoff_Asphalt_R", 0.08))
        # Iconic Monaco Tunnel shell over progress 0.45..0.54
        n = len(frames)
        t_start = int(0.45 * n)
        t_end = int(0.54 * n)
        sub = frames[t_start:t_end]
        if len(sub) >= 2:
            verts, faces = [], []
            for f in sub:
                wl, wr = f["wl"] + runoff + 0.4, f["wr"] + runoff + 0.4
                z = f["z"]
                verts.extend([
                    (f["x"] + f["nx"] * wl, f["y"] + f["ny"] * wl, z),
                    (f["x"] + f["nx"] * wl, f["y"] + f["ny"] * wl, z + 5.8),
                    (f["x"] - f["nx"] * wr, f["y"] - f["ny"] * wr, z + 5.8),
                    (f["x"] - f["nx"] * wr, f["y"] - f["ny"] * wr, z),
                ])
            for i in range(len(sub) - 1):
                a, b = i * 4, (i + 1) * 4
                faces.extend([(a, b, b + 1, a + 1), (a + 1, b + 1, b + 2, a + 2), (a + 2, b + 2, b + 3, a + 3)])
            objs.append(make_mesh_object("Monaco_Tunnel", verts, faces, mats["Barrier_Wall"]))
    else:
        objs.append(build_ribbon(frames, lambda f: f["wl"] + runoff * 0.45, lambda f: f["wl"] + 0.95, -0.02, 0.0, closed, mats["Track_Runoff_Asphalt"], "Track_Runoff_Asphalt", 0.08))
        objs.append(build_ribbon(frames, lambda f: -(f["wr"] + 0.95), lambda f: -(f["wr"] + runoff * 0.45), 0.0, -0.02, closed, mats["Track_Gravel"], "Track_Gravel", 0.08))
        objs.append(build_ribbon(frames, lambda f: f["wl"] + runoff, lambda f: f["wl"] + runoff * 0.45, -0.05, -0.02, closed, mats["Track_Grass"], "Track_Grass", 0.04))
        objs.append(build_ribbon(frames, lambda f: -(f["wr"] + runoff * 0.45), lambda f: -(f["wr"] + runoff), -0.02, -0.05, closed, mats["Track_Grass"], "Track_Grass_R", 0.04))

    objs.append(build_ribbon(frames, lambda f: f["wl"] + runoff + 60.0, lambda f: f["wl"] + runoff, -1.8, -0.08, closed, mats["Terrain_Base"], "Terrain_Base", 0.015))
    objs.append(build_ribbon(frames, lambda f: -(f["wr"] + runoff), lambda f: -(f["wr"] + runoff + 60.0), -0.08, -1.8, closed, mats["Terrain_Base"], "Terrain_Base_R", 0.015))
    return [o for o in objs if o is not None]
