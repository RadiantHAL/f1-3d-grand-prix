"""Trackside barrier walls, concrete street walls, tyre stacks, and catch fencing."""
from geometry_engine import make_mesh_object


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
        z = f["z"]
        s = f["s"] * 0.25
        verts.extend([
            (ox_in, oy_in, z - 0.35),
            (ox_in, oy_in, z + height),
            (ox_out, oy_out, z + height),
            (ox_out, oy_out, z - 0.35),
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
    if biome == "street_harbour":
        # Close concrete street-circuit barriers (Monaco)
        objs.append(build_extruded_wall(frames, lambda f: f["wl"] + runoff, 1.25, 0.55, closed, mats["Barrier_Wall"], "Barrier_Concrete"))
        objs.append(build_extruded_wall(frames, lambda f: -(f["wr"] + runoff), 1.25, 0.55, closed, mats["Barrier_Wall"], "Barrier_Wall"))
    else:
        objs.append(build_extruded_wall(frames, lambda f: f["wl"] + runoff, 1.15, 0.45, closed, mats["Barrier_Wall"], "Barrier_Wall"))
        objs.append(build_extruded_wall(frames, lambda f: -(f["wr"] + runoff), 1.15, 0.45, closed, mats["Barrier_Wall"], "Barrier_Wall_R"))
    objs.append(build_extruded_wall(frames, lambda f: f["wl"] + runoff + 0.3, 3.2, 0.14, closed, mats["Catch_Fence"], "Catch_Fence"))
    return [o for o in objs if o is not None]
