"""Trackside barrier walls, concrete street walls, Tecpro safety walls, and catch fencing."""
from geometry_engine import make_mesh_object
from banking_engine import lateral_z_offset


def build_extruded_wall(
    frames: list[dict],
    offset_fn,
    height: float,
    thickness: float,
    closed: bool,
    material,
    name: str,
    i_start: int = 0,
    i_end: int | None = None,
):
    if i_end is None:
        i_end = len(frames)
    sub = frames[i_start:i_end]
    if len(sub) < 2:
        return None
    local_closed = closed and i_start == 0 and i_end == len(frames)
    verts = []
    uvs = []
    faces = []
    for f in sub:
        off = float(offset_fn(f))
        sign = 1.0 if off >= 0 else -1.0
        ox_in = f["x"] + f["nx"] * off
        oy_in = f["y"] + f["ny"] * off
        ox_out = f["x"] + f["nx"] * (off + sign * thickness)
        oy_out = f["y"] + f["ny"] * (off + sign * thickness)
        z_base = f["z"] + lateral_z_offset(off, f["bank_rad"], f["camber_rad"])
        s = f["s"] * 0.25
        verts.extend([
            (ox_in, oy_in, z_base - 0.55),
            (ox_in, oy_in, z_base + height),
            (ox_out, oy_out, z_base + height),
            (ox_out, oy_out, z_base - 0.55),
        ])
        uvs.extend([(s, 0.0), (s, 1.0), (s, 1.0), (s, 0.0)])
    m = len(sub)
    segs = m if local_closed else m - 1
    for i in range(segs):
        a = i * 4
        b = ((i + 1) % m) * 4
        faces.append((a, b, b + 1, a + 1))
        faces.append((a + 1, b + 1, b + 2, a + 2))
        faces.append((a + 2, b + 2, b + 3, a + 3))
    return make_mesh_object(name, verts, faces, material, uvs)


def build_barriers(frames: list[dict], runoff: float, biome: str, closed: bool, mats: dict) -> list:
    objs = []
    is_street = biome in ("street_harbour", "night_city")
    if is_street:
        # Flush concrete & Armco street barriers hugging the kerb/white line (zero grass verge)
        wall_off = max(1.1, min(2.2, runoff))
        objs.append(build_extruded_wall(frames, lambda f: f["wl"] + wall_off, 1.35, 0.55, closed, mats["Barrier_Wall"], "Barrier_Concrete_L"))
        objs.append(build_extruded_wall(frames, lambda f: -(f["wr"] + wall_off), 1.35, 0.55, closed, mats["Barrier_Wall"], "Barrier_Concrete_R"))
        objs.append(build_extruded_wall(frames, lambda f: f["wl"] + wall_off + 0.30, 3.4, 0.14, closed, mats["Catch_Fence"], "Catch_Fence_L"))
        objs.append(build_extruded_wall(frames, lambda f: -(f["wr"] + wall_off + 0.30), 3.4, 0.14, closed, mats["Catch_Fence"], "Catch_Fence_R"))
    else:
        # Grade-1 continuous barriers following outer variable width + runoff + Tecpro outer edge
        objs.append(build_extruded_wall(frames, lambda f: f["wl"] + runoff, 1.20, 0.50, closed, mats["Barrier_Wall"], "Barrier_Wall_L"))
        objs.append(build_extruded_wall(frames, lambda f: -(f["wr"] + runoff), 1.20, 0.50, closed, mats["Barrier_Wall"], "Barrier_Wall_R"))
        objs.append(build_extruded_wall(frames, lambda f: f["wl"] + runoff + 0.32, 3.2, 0.14, closed, mats["Catch_Fence"], "Catch_Fence_L"))
        objs.append(build_extruded_wall(frames, lambda f: -(f["wr"] + runoff + 0.32), 3.2, 0.14, closed, mats["Catch_Fence"], "Catch_Fence_R"))
    return [o for o in objs if o is not None]
