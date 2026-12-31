"""Core Blender mesh, variable-width road-ribbon, and Z-fighting-free track markings builder."""
try:
    import bpy
except ImportError:
    bpy = None
from banking_engine import lateral_z_offset


def make_mesh_object(name: str, verts: list, faces: list, material, uvs=None):
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    if uvs and len(uvs) == len(verts):
        uv_layer = mesh.uv_layers.new(name="UVMap")
        for poly in mesh.polygons:
            for li in poly.loop_indices:
                vi = mesh.loops[li].vertex_index
                uv_layer.data[li].uv = uvs[vi]
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if material is not None:
        obj.data.materials.append(material)
    return obj


def apply_variable_widths(
    frames: list[dict],
    base_width: float = 12.0,
    straight_width: float = 14.5,
    hairpin_width: float = 17.5,
    is_street: bool = False,
) -> None:
    """Assign per-station variable `wl` / `wr` matching FIA start grid, Grade-1, and street widths."""
    n = len(frames)
    if n == 0:
        return
    raw_hw = []
    for f in frames:
        p = f["progress"]
        k = abs(f["curvature"])
        if p < 0.06 or p > 0.94:
            # FIA start/finish grid straight (12–15 m for staggered 2-by-2 grid boxes)
            w = max(12.0, min(15.0, straight_width))
        elif is_street:
            # Narrow authentic street width (7.5–10.5 m)
            ck = max(0.0, min(1.0, (k - 0.004) / 0.035))
            w = max(7.5, min(10.5, base_width * (1.0 - 0.22 * ck)))
        else:
            # Grade-1 circuits widen smoothly into heavy braking hairpins & chicanes (16–20 m)
            ck = max(0.0, min(1.0, (k - 0.006) / 0.025))
            w = base_width * (1.0 - ck) + hairpin_width * ck
        raw_hw.append(w * 0.5)

    # Smooth transitions gently across adjacent stations
    for i in range(n):
        acc = 0.0
        cnt = 0
        for d in range(-3, 4):
            acc += raw_hw[(i + d) % n]
            cnt += 1
        hw = acc / cnt
        frames[i]["wl"] = hw
        frames[i]["wr"] = hw


def build_ribbon(
    frames: list[dict],
    offset_left,
    offset_right,
    z_offset_l: float,
    z_offset_r: float,
    closed: bool,
    material,
    name: str,
    v_scale: float = 0.12,
    i_start: int = 0,
    i_end: int | None = None,
):
    if i_end is None:
        i_end = len(frames)
    sub = frames[i_start:i_end]
    if len(sub) < 2:
        return None
    local_closed = closed and i_start == 0 and i_end == len(frames)
    # Use a 3-vertex cross-section (left, centerline, right) whenever the ribbon spans
    # across the centerline so crowned camber never sags below z=0 or jumps at banked entries.
    ol0 = offset_left(sub[0]) if callable(offset_left) else float(offset_left)
    or0 = offset_right(sub[0]) if callable(offset_right) else float(offset_right)
    use_center = (ol0 > 0.5 and or0 < -0.5)
    verts = []
    uvs = []
    faces = []
    for f in sub:
        ol = offset_left(f) if callable(offset_left) else float(offset_left)
        orr = offset_right(f) if callable(offset_right) else float(offset_right)
        dz_l = lateral_z_offset(ol, f["bank_rad"], f["camber_rad"]) + z_offset_l
        dz_r = lateral_z_offset(orr, f["bank_rad"], f["camber_rad"]) + z_offset_r
        verts.append((f["x"] + f["nx"] * ol, f["y"] + f["ny"] * ol, f["z"] + dz_l))
        if use_center:
            t_mid = ol / max(ol - orr, 1e-6)
            dz_m = z_offset_l * (1.0 - t_mid) + z_offset_r * t_mid
            verts.append((f["x"], f["y"], f["z"] + dz_m))
            uvs.append((0.0, f["s"] * v_scale))
            uvs.append((t_mid, f["s"] * v_scale))
            uvs.append((1.0, f["s"] * v_scale))
        else:
            uvs.append((0.0, f["s"] * v_scale))
            uvs.append((1.0, f["s"] * v_scale))
        verts.append((f["x"] + f["nx"] * orr, f["y"] + f["ny"] * orr, f["z"] + dz_r))
    m = len(sub)
    segs = m if local_closed else m - 1
    stride = 3 if use_center else 2
    for i in range(segs):
        a = i * stride
        b = ((i + 1) % m) * stride
        faces.append((a, b, b + 1, a + 1))
        if use_center:
            faces.append((a + 1, b + 1, b + 2, a + 2))
    return make_mesh_object(name, verts, faces, material, uvs)


def build_track_markings(
    frames: list[dict],
    drs_zones: list[dict] | None,
    closed: bool,
    mats: dict,
) -> list:
    """Crisp, Z-fighting-free FIA track markings (+0.012 m above asphalt):
    - White left/right track-edge boundary lines
    - Checkered Start/Finish line
    - 22 staggered 2-by-2 starting grid boxes
    - DRS activation lines
    """
    objs = []
    z_lift = 0.012
    white_mat = mats.get("Track_Marking_White", mats["Track_Kerb_R"])
    chk_mat = mats.get("Track_Marking_Checkered", white_mat)
    drs_mat = mats.get("Track_DRS_Line", white_mat)

    # 1. White track-edge boundary lines
    objs.append(build_ribbon(frames, lambda f: f["wl"] - 0.10, lambda f: f["wl"] - 0.30, z_lift, z_lift, closed, white_mat, "Track_Line_L", v_scale=0.1))
    objs.append(build_ribbon(frames, lambda f: -(f["wr"] - 0.30), lambda f: -(f["wr"] - 0.10), z_lift, z_lift, closed, white_mat, "Track_Line_R", v_scale=0.1))

    # 2. Checkered Start/Finish line at frames[0]
    if closed and len(frames) >= 4:
        f0 = frames[0]
        wl, wr = f0["wl"] - 0.15, f0["wr"] - 0.15
        n_cols = max(8, int(round((wl + wr) / 0.85)))
        verts, faces, uvs = [], [], []
        for c in range(n_cols):
            if c % 2 != 0:
                continue
            l0 = -wr + (wl + wr) * (c / n_cols)
            l1 = -wr + (wl + wr) * ((c + 1) / n_cols)
            for r_off in (-0.9, 0.0):
                if (c // 1 + (0 if r_off < 0 else 1)) % 2 != 0:
                    continue
                base = len(verts)
                for ds, dl in ((r_off, l0), (r_off + 0.9, l0), (r_off + 0.9, l1), (r_off, l1)):
                    dz = lateral_z_offset(dl, f0["bank_rad"], f0["camber_rad"]) + z_lift + 0.002
                    verts.append((f0["x"] + f0["tx"] * ds + f0["nx"] * dl, f0["y"] + f0["ty"] * ds + f0["ny"] * dl, f0["z"] + dz))
                    uvs.append((0.0, 0.0))
                faces.append((base, base + 1, base + 2, base + 3))
        if verts:
            objs.append(make_mesh_object("Track_StartFinish_Checkered", verts, faces, chk_mat, uvs))

        # 3. 22 staggered 2-by-2 starting grid boxes placed by exact metric distance behind Start/Finish
        n = len(frames)
        total_s = frames[-1]["s"] + max(0.1, ((frames[0]["x"] - frames[-1]["x"]) ** 2 + (frames[0]["y"] - frames[-1]["y"]) ** 2) ** 0.5)
        g_verts, g_faces, g_uvs = [], [], []
        for slot in range(22):
            row = slot // 2
            side = -1.0 if slot % 2 == 0 else 1.0
            dist_back = 10.0 + row * 8.0 + (0.0 if side < 0 else 4.0)
            target_s = (total_s - dist_back) % total_s
            f = min(frames, key=lambda fr: abs(fr["s"] - target_s))
            lat = side * min(2.35, min(f["wl"], f["wr"]) * 0.42)
            # U-shaped FIA grid box bracket (front bar + 2 side bars)
            bars = [
                (1.2, 1.38, lat - 1.15, lat + 1.15),
                (-0.4, 1.38, lat - 1.15, lat - 0.98),
                (-0.4, 1.38, lat + 0.98, lat + 1.15),
            ]
            for s0, s1, l0, l1 in bars:
                base = len(g_verts)
                for ds, dl in ((s0, l0), (s1, l0), (s1, l1), (s0, l1)):
                    dz = lateral_z_offset(dl, f["bank_rad"], f["camber_rad"]) + z_lift + 0.002
                    g_verts.append((f["x"] + f["tx"] * ds + f["nx"] * dl, f["y"] + f["ty"] * ds + f["ny"] * dl, f["z"] + dz))
                    g_uvs.append((0.0, 0.0))
                g_faces.append((base, base + 1, base + 2, base + 3))
        if g_verts:
            objs.append(make_mesh_object("Track_Grid_Boxes", g_verts, g_faces, white_mat, g_uvs))

    # 4. DRS activation lines
    if drs_zones:
        d_verts, d_faces, d_uvs = [], [], []
        for dz_cfg in drs_zones:
            sp = float(dz_cfg.get("startProgress", 0.0))
            f = frames[int(sp * (len(frames) - 1)) % len(frames)]
            wl, wr = f["wl"] - 0.25, f["wr"] - 0.25
            base = len(d_verts)
            for ds, dl in ((-0.25, -wr), (0.25, -wr), (0.25, wl), (-0.25, wl)):
                dz = lateral_z_offset(dl, f["bank_rad"], f["camber_rad"]) + z_lift + 0.002
                d_verts.append((f["x"] + f["tx"] * ds + f["nx"] * dl, f["y"] + f["ty"] * ds + f["ny"] * dl, f["z"] + dz))
                d_uvs.append((0.0, 0.0))
            d_faces.append((base, base + 1, base + 2, base + 3))
        if d_verts:
            objs.append(make_mesh_object("Track_DRS_Lines", d_verts, d_faces, drs_mat, d_uvs))

    return [o for o in objs if o is not None]
