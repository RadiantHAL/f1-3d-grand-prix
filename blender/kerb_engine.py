"""Procedural 3D circuit-specific FIA kerb geometry following variable road width and banking."""
from geometry_engine import build_ribbon, make_mesh_object
from banking_engine import lateral_z_offset


def _build_segmented_rumble_kerbs(
    frames: list[dict],
    side: int,
    width_m: float,
    lip_h: float,
    closed: bool,
    mat_a,
    mat_b,
    name_prefix: str,
) -> list:
    """Build flush alternating-color FIA rumble-strip kerbs along apex/exit corner zones."""
    n = len(frames)
    segs = n if closed else n - 1
    va, fa, uva = [], [], []
    vb, fb, uvb = [], [], []
    stripe_len = 2.0

    for i in range(segs):
        f0 = frames[i]
        f1 = frames[(i + 1) % n]
        # Street circuits keep narrower painted kerbs; Grade-1 places wide rumble strips in corners & exits
        k = max(abs(f0["curvature"]), abs(f1["curvature"]))
        active = (f0["kerb_l"] if side > 0 else f0["kerb_r"]) > 0 or k > 0.0045
        if not active:
            continue

        # Alternating red/white, red/yellow, black/white stripes by metric arc length
        use_a = (int(f0["s"] // stripe_len) % 2) == 0
        verts, faces, uvs = (va, fa, uva) if use_a else (vb, fb, uvb)
        base = len(verts)

        if side > 0:
            o_in0, o_out0 = f0["wl"], f0["wl"] + width_m
            o_in1, o_out1 = f1["wl"], f1["wl"] + width_m
        else:
            o_in0, o_out0 = -f0["wr"], -(f0["wr"] + width_m)
            o_in1, o_out1 = -f1["wr"], -(f1["wr"] + width_m)

        # Flush inner lip (0.004 m above asphalt edge) rising to outer rumble lip
        p0_in = (f0["x"] + f0["nx"] * o_in0, f0["y"] + f0["ny"] * o_in0, f0["z"] + lateral_z_offset(o_in0, f0["bank_rad"], f0["camber_rad"]) + 0.004)
        p0_out = (f0["x"] + f0["nx"] * o_out0, f0["y"] + f0["ny"] * o_out0, f0["z"] + lateral_z_offset(o_out0, f0["bank_rad"], f0["camber_rad"]) + lip_h)
        p1_out = (f1["x"] + f1["nx"] * o_out1, f1["y"] + f1["ny"] * o_out1, f1["z"] + lateral_z_offset(o_out1, f1["bank_rad"], f1["camber_rad"]) + lip_h)
        p1_in = (f1["x"] + f1["nx"] * o_in1, f1["y"] + f1["ny"] * o_in1, f1["z"] + lateral_z_offset(o_in1, f1["bank_rad"], f1["camber_rad"]) + 0.004)

        verts.extend((p0_in, p0_out, p1_out, p1_in) if side > 0 else (p0_out, p0_in, p1_in, p1_out))
        uvs.extend(((0.0, f0["s"] * 0.5), (1.0, f0["s"] * 0.5), (1.0, f1["s"] * 0.5), (0.0, f1["s"] * 0.5)))
        faces.append((base, base + 1, base + 2, base + 3))

    out = []
    if va:
        out.append(make_mesh_object(f"{name_prefix}_A", va, fa, mat_a, uva))
    if vb:
        out.append(make_mesh_object(f"{name_prefix}_B", vb, fb, mat_b, uvb))
    return out


def build_kerbs(frames: list[dict], closed: bool, mats: dict, is_street: bool = False) -> list:
    width_m = 0.65 if is_street else 1.25
    lip_h = 0.022 if is_street else 0.042
    objs = []
    objs.extend(_build_segmented_rumble_kerbs(frames, 1, width_m, lip_h, closed, mats["Track_Kerb_L"], mats["Track_Kerb_R"], "Track_Kerb_L"))
    objs.extend(_build_segmented_rumble_kerbs(frames, -1, width_m, lip_h, closed, mats["Track_Kerb_L"], mats["Track_Kerb_R"], "Track_Kerb_R"))
    if not objs:
        # Fallback continuous thin edge kerb if no corner curvature flags existed
        objs.append(build_ribbon(frames, lambda f: f["wl"] + width_m, lambda f: f["wl"], lip_h, 0.004, closed, mats["Track_Kerb_L"], "Track_Kerb_L", v_scale=0.55))
        objs.append(build_ribbon(frames, lambda f: -f["wr"], lambda f: -(f["wr"] + width_m), 0.004, lip_h, closed, mats["Track_Kerb_R"], "Track_Kerb_R", v_scale=0.55))
    return [k for k in objs if k is not None]
