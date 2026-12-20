import os
import math
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Matrix

OUT_DIR = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "..", "public", "models")
)
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def _set_input(bsdf, names, value):
    for n in names:
        if n in bsdf.inputs:
            bsdf.inputs[n].default_value = value
            return bsdf.inputs[n]
    return None


def _pack_numpy_image(name, rgb_arr, colorspace="sRGB"):
    h, w, _ = rgb_arr.shape
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[:, :, :3] = np.clip(rgb_arr, 0.0, 1.0)
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=False)
    try:
        img.colorspace_settings.name = colorspace
    except Exception:
        pass
    img.pixels.foreach_set(rgba.ravel())
    img.pack()
    return img


def make_carbon_textures(size=256):
    """2x2 diagonal twill carbon-fiber albedo + roughness maps."""
    yy, xx = np.mgrid[0:size, 0:size]
    cell = 8
    gx = (xx // cell) % 4
    gy = (yy // cell) % 4
    warp = ((gx + gy) % 4) < 2
    fx = (xx % cell) / float(cell)
    fy = (yy % cell) / float(cell)
    sheen_warp = 0.5 + 0.5 * np.sin(fy * math.pi)
    sheen_weft = 0.5 + 0.5 * np.sin(fx * math.pi)
    val = np.where(warp, 0.045 + 0.055 * sheen_warp, 0.025 + 0.038 * sheen_weft)
    albedo = np.stack([val * 0.96, val * 1.0, val * 1.08], axis=-1)
    rough = np.where(warp, 0.24 + 0.14 * (1.0 - sheen_warp), 0.36 + 0.14 * (1.0 - sheen_weft))
    rough_rgb = np.stack([rough, rough, rough], axis=-1)
    return (
        _pack_numpy_image("CarbonWeaveCol", albedo, "sRGB"),
        _pack_numpy_image("CarbonWeaveRough", rough_rgb, "Non-Color"),
    )


def make_garage_floor_tex(size=512):
    """Dark glossy epoxy pit-garage floor with tiles and subtle yellow safety guide rails."""
    arr = np.zeros((size, size, 3), dtype=np.float32)
    arr[:, :] = (0.11, 0.13, 0.17)
    rng = np.random.default_rng(11)
    tile = size // 8
    for ty in range(8):
        for tx in range(8):
            delta = rng.uniform(-0.015, 0.018)
            arr[ty * tile : (ty + 1) * tile, tx * tile : (tx + 1) * tile] += delta
    for k in range(0, size, tile):
        arr[max(0, k - 1) : k + 1, :] = (0.04, 0.05, 0.07)
        arr[:, max(0, k - 1) : k + 1] = (0.04, 0.05, 0.07)
    # guide rails along garage length
    for x in (int(size * 0.28), int(size * 0.72)):
        arr[:, x - 3 : x + 3] = (0.92, 0.72, 0.08)
    # dashed center alignment
    cx = size // 2
    for y in range(0, size, 36):
        arr[y : min(size, y + 20), cx - 2 : cx + 2] = (0.86, 0.90, 0.95)
    # front hazard stripe
    for x in range(0, size, 24):
        arr[size - 16 :, x : min(size, x + 12)] = (0.90, 0.70, 0.08)
    return _pack_numpy_image("GarageFloorTex", arr, "sRGB")


def make_telemetry_screen_tex(w=512, h=192):
    """Crisp motorsport pit-wall telemetry wall texture."""
    arr = np.zeros((h, w, 3), dtype=np.float32)
    arr[:, :] = (0.03, 0.06, 0.10)
    # 3 monitor panels
    pw = w // 3
    for p in range(3):
        x0, x1 = p * pw + 6, (p + 1) * pw - 6
        arr[8 : h - 8, x0:x1] = (0.04, 0.09, 0.14)
        arr[8:20, x0:x1] = (0.0, 0.65, 0.85) if p != 1 else (0.92, 0.16, 0.22)
        for gy in range(36, h - 18, 22):
            arr[gy : gy + 1, x0 + 6 : x1 - 6] = (0.10, 0.22, 0.30)
        # waveform curve
        xs = np.arange(x0 + 8, x1 - 8)
        t = np.linspace(0, math.pi * 4 + p, len(xs))
        ys = np.clip((h * 0.56 + np.sin(t) * 28 + np.cos(t * 2.1) * 14).astype(int), 28, h - 16)
        col = (0.15, 0.90, 0.98) if p == 0 else ((0.18, 0.92, 0.52) if p == 2 else (1.0, 0.72, 0.15))
        for dx, dy in zip(xs, ys):
            arr[max(0, dy - 1) : min(h, dy + 2), dx] = col
    return _pack_numpy_image("TelemetryWallTex", arr, "sRGB")


def make_mat(
    name,
    color,
    roughness=0.35,
    metallic=0.2,
    emission=None,
    emission_strength=2.4,
    coat=0.0,
    coat_roughness=0.08,
    image=None,
    rough_image=None,
    uv_scale=1.0,
):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if not bsdf:
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    _set_input(bsdf, ["Base Color"], (*color, 1.0))
    _set_input(bsdf, ["Roughness"], roughness)
    _set_input(bsdf, ["Metallic"], metallic)
    if coat > 0:
        _set_input(bsdf, ["Coat Weight", "Clearcoat"], coat)
        _set_input(bsdf, ["Coat Roughness", "Clearcoat Roughness"], coat_roughness)
    if emission:
        _set_input(bsdf, ["Emission Color", "Emission"], (*emission, 1.0))
        _set_input(bsdf, ["Emission Strength"], emission_strength)

    if image is not None or rough_image is not None:
        texcoord = nt.nodes.new("ShaderNodeTexCoord")
        mapping = nt.nodes.new("ShaderNodeMapping")
        mapping.inputs["Scale"].default_value = (uv_scale, uv_scale, uv_scale)
        nt.links.new(texcoord.outputs["UV"], mapping.inputs["Vector"])
        if image is not None:
            tex_node = nt.nodes.new("ShaderNodeTexImage")
            tex_node.image = image
            nt.links.new(mapping.outputs["Vector"], tex_node.inputs["Vector"])
            nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])
        if rough_image is not None:
            r_node = nt.nodes.new("ShaderNodeTexImage")
            r_node.image = rough_image
            nt.links.new(mapping.outputs["Vector"], r_node.inputs["Vector"])
            nt.links.new(r_node.outputs["Color"], bsdf.inputs["Roughness"])
    return mat


def make_carbon_mat():
    col_img, rough_img = make_carbon_textures(256)
    return make_mat(
        "CarbonFiber",
        (0.06, 0.07, 0.09),
        roughness=0.30,
        metallic=0.28,
        coat=0.45,
        coat_roughness=0.14,
        image=col_img,
        rough_image=rough_img,
        uv_scale=6.0,
    )


def _auto_box_uv(mesh, scale=1.0):
    if not mesh.uv_layers:
        mesh.uv_layers.new(name="UVMap")
    uv_layer = mesh.uv_layers.active.data
    verts = mesh.vertices
    for poly in mesh.polygons:
        n = poly.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for li in poly.loop_indices:
            co = verts[mesh.loops[li].vertex_index].co
            if az >= ax and az >= ay:
                uv_layer[li].uv = (co.x * scale, co.y * scale)
            elif ax >= ay:
                uv_layer[li].uv = (co.y * scale, co.z * scale)
            else:
                uv_layer[li].uv = (co.x * scale, co.z * scale)


def _finish_obj(obj, mat, smooth=True, uv_scale=1.0):
    _auto_box_uv(obj.data, scale=uv_scale)
    obj.data.materials.append(mat)
    if smooth:
        for poly in obj.data.polygons:
            poly.use_smooth = True
    return obj


def add_box(name, size, loc, mat, bevel=0.03, rot=(0, 0, 0), subsurf=0, taper=None, segs=3, uv_scale=1.0):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if taper is not None:
        axis_len, fy, fz = taper
        for v in obj.data.vertices:
            if v.co.x > 0:
                t = min(max(v.co.x / max(axis_len, 0.01), 0), 1)
                v.co.y *= 1.0 + (fy - 1.0) * t
                v.co.z *= 1.0 + (fz - 1.0) * t
        obj.data.update()
    if bevel > 0:
        mod = obj.modifiers.new(name="Bevel", type="BEVEL")
        mod.width = bevel
        mod.segments = segs
        bpy.ops.object.modifier_apply(modifier=mod.name)
    if subsurf > 0:
        mod = obj.modifiers.new(name="Subsurf", type="SUBSURF")
        mod.levels = subsurf
        mod.render_levels = subsurf
        bpy.ops.object.modifier_apply(modifier=mod.name)
    return _finish_obj(obj, mat, smooth=True, uv_scale=uv_scale)


def add_cyl(name, radius, depth, loc, mat, rot=(0, 0, 0), verts=32, bevel=0.0, uv_scale=1.0):
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot
    )
    obj = bpy.context.active_object
    obj.name = name
    if bevel > 0:
        mod = obj.modifiers.new(name="Bevel", type="BEVEL")
        mod.width = bevel
        mod.segments = 2
        bpy.ops.object.modifier_apply(modifier=mod.name)
    return _finish_obj(obj, mat, smooth=True, uv_scale=uv_scale)


def add_torus(name, major, minor, loc, mat, rot=(0, 0, 0), segs=36, minor_segs=12):
    bpy.ops.mesh.primitive_torus_add(
        major_radius=major,
        minor_radius=minor,
        major_segments=segs,
        minor_segments=minor_segs,
        location=loc,
        rotation=rot,
    )
    obj = bpy.context.active_object
    obj.name = name
    return _finish_obj(obj, mat, smooth=True)


def add_sphere(name, radius, loc, mat, segs=32, rings=20, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_uv_sphere_add(
        segments=segs, ring_count=rings, radius=radius, location=loc
    )
    obj = bpy.context.active_object
    obj.name = name
    if scale != (1, 1, 1):
        obj.scale = scale
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return _finish_obj(obj, mat, smooth=True)


def add_loft(name, sections, mat, closed_caps=True, subsurf=1, segs=28, bottom_flat=0.62, uv_scale=0.8):
    """High-res organic lofted mesh from (x, z_bottom, z_top, half_y, mid_z_bulge) profiles."""
    bm = bmesh.new()
    rings = []
    for x, zb, zt, hy, bulge in sections:
        zc = (zb + zt) * 0.5
        hz = (zt - zb) * 0.5
        ring = []
        for i in range(segs):
            ang = (i / segs) * math.pi * 2.0
            sy = math.cos(ang)
            sz = math.sin(ang)
            if sz < 0:
                sz = -math.pow(abs(sz), bottom_flat)
            y = sy * hy * (1.0 + bulge * (1.0 - abs(sz)))
            z = zc + sz * hz
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)

    for r_idx in range(len(rings) - 1):
        r0 = rings[r_idx]
        r1 = rings[r_idx + 1]
        for i in range(segs):
            j = (i + 1) % segs
            bm.faces.new((r0[i], r0[j], r1[j], r1[i]))

    if closed_caps:
        bm.faces.new(rings[0][::-1])
        bm.faces.new(rings[-1])

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    if subsurf > 0:
        mod = obj.modifiers.new(name="Subsurf", type="SUBSURF")
        mod.levels = subsurf
        mod.render_levels = subsurf
        bpy.context.view_layer.objects.active = obj
        obj.select_set(True)
        bpy.ops.object.modifier_apply(modifier=mod.name)
        obj.select_set(False)
    return _finish_obj(obj, mat, smooth=True, uv_scale=uv_scale)


def add_tube(name, points, radius, mat, segs=12):
    """Smooth tubular mesh swept along a polyline of (x, y, z) points (for halos, struts, rollcages)."""
    bm = bmesh.new()
    rings = []
    n = len(points)
    for i, p in enumerate(points):
        pv = Vector(p)
        if i == 0:
            t = (Vector(points[1]) - pv).normalized()
        elif i == n - 1:
            t = (pv - Vector(points[i - 1])).normalized()
        else:
            t = (Vector(points[i + 1]) - Vector(points[i - 1])).normalized()
        up = Vector((0, 0, 1)) if abs(t.z) < 0.92 else Vector((1, 0, 0))
        u = t.cross(up).normalized()
        v = t.cross(u).normalized()
        ring = []
        for s in range(segs):
            a = (s / segs) * math.pi * 2.0
            co = pv + (u * math.cos(a) + v * math.sin(a)) * radius
            ring.append(bm.verts.new(co))
        rings.append(ring)
    for i in range(n - 1):
        r0, r1 = rings[i], rings[i + 1]
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return _finish_obj(obj, mat, smooth=True)


def add_beam(name, p0, p1, radius, mat, segs=10):
    return add_tube(name, [p0, p1], radius, mat, segs=segs)


def add_revolved_tire(name, r_outer, width, mat, segs=36):
    """Smooth revolved slick racing tyre with rounded shoulders and flat contact tread."""
    bm = bmesh.new()
    hw = width * 0.5
    r_inner = r_outer * 0.62
    profile = [
        (-hw * 0.92, r_inner),
        (-hw * 0.98, r_outer * 0.72),
        (-hw * 1.01, r_outer * 0.85),
        (-hw * 0.94, r_outer * 0.96),
        (-hw * 0.80, r_outer * 0.996),
        (-hw * 0.35, r_outer),
        (hw * 0.35, r_outer),
        (hw * 0.80, r_outer * 0.996),
        (hw * 0.94, r_outer * 0.96),
        (hw * 1.01, r_outer * 0.85),
        (hw * 0.98, r_outer * 0.72),
        (hw * 0.92, r_inner),
    ]
    rings = []
    for i in range(segs):
        a = (i / segs) * math.pi * 2.0
        ca, sa = math.cos(a), math.sin(a)
        ring = [bm.verts.new((ca * rad, y, sa * rad)) for (y, rad) in profile]
        rings.append(ring)
    m = len(profile)
    for i in range(segs):
        r0 = rings[i]
        r1 = rings[(i + 1) % segs]
        for j in range(m):
            jn = (j + 1) % m
            bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return _finish_obj(obj, mat, smooth=True)


def add_detailed_wheels(
    x_front, x_rear, y_half, r_front, r_rear, w_front, w_rear,
    rubber_mat, rim_mat, ring_mat, accent_mat, carbon_mat
):
    disc_mat = make_mat("BrakeDiscMetal", (0.34, 0.36, 0.40), roughness=0.38, metallic=0.88)
    for x, r, w, tag in [(x_front, r_front, w_front, "F"), (x_rear, r_rear, w_rear, "R")]:
        for side, stag in [(-1, "L"), (1, "R")]:
            y = side * y_half
            parent = bpy.data.objects.new(f"Wheel_{tag}{stag}", None)
            parent.location = (x, y, r)
            bpy.context.collection.objects.link(parent)

            outer_y = side * (w * 0.46)
            parts = [
                add_revolved_tire(f"Tire_{tag}{stag}", r, w, rubber_mat, segs=36),
                # Recessed alloy rim barrel + lip
                add_cyl(f"RimBarrel_{tag}{stag}", r * 0.635, w * 0.88, (0, 0, 0), carbon_mat, rot=(math.pi / 2, 0, 0), verts=32),
                add_torus(
                    f"RimLip_{tag}{stag}",
                    r * 0.625,
                    0.014,
                    (0, outer_y + side * 0.008, 0),
                    rim_mat,
                    rot=(math.pi / 2, 0, 0),
                    segs=36,
                    minor_segs=10,
                ),
                # Pirelli-style sidewall compound ring (runtime recolored via TireRing)
                add_torus(
                    f"TireRing_{tag}{stag}",
                    r * 0.77,
                    0.018,
                    (0, side * (w * 0.5 + 0.003), 0),
                    ring_mat,
                    rot=(math.pi / 2, 0, 0),
                    segs=36,
                    minor_segs=10,
                ),
                # Central anodized center-lock wheel nut
                add_cyl(
                    f"Nut_{tag}{stag}",
                    r * 0.14,
                    w * 0.22,
                    (0, outer_y + side * 0.01, 0),
                    accent_mat,
                    rot=(math.pi / 2, 0, 0),
                    verts=12,
                    bevel=0.008,
                ),
                add_cyl(
                    f"HubCap_{tag}{stag}",
                    r * 0.19,
                    w * 0.14,
                    (0, outer_y - side * 0.01, 0),
                    carbon_mat,
                    rot=(math.pi / 2, 0, 0),
                    verts=18,
                ),
                # Ventilated brake rotor & painted brake caliper inside rim barrel
                add_cyl(
                    f"BrakeRotor_{tag}{stag}",
                    r * 0.48,
                    0.036,
                    (0, side * (w * 0.12), 0),
                    disc_mat,
                    rot=(math.pi / 2, 0, 0),
                    verts=28,
                ),
                add_box(
                    f"Caliper_{tag}{stag}",
                    (r * 0.24, 0.085, r * 0.44),
                    (-r * 0.34, side * (w * 0.12), r * 0.08),
                    accent_mat,
                    bevel=0.012,
                ),
            ]
            # 10 sculpted concave Y-spokes
            for s_idx in range(10):
                ang = (s_idx / 10.0) * math.pi * 2.0
                branch = 0.09 if s_idx % 2 == 0 else -0.09
                p_in = (math.cos(ang) * r * 0.16, outer_y - side * 0.008, math.sin(ang) * r * 0.16)
                p_out = (math.cos(ang + branch) * r * 0.61, outer_y + side * 0.006, math.sin(ang + branch) * r * 0.61)
                parts.append(add_beam(f"Spoke_{tag}{stag}_{s_idx}", p_in, p_out, 0.016, rim_mat, segs=8))
            for p in parts:
                p.parent = parent


def export_glb(filename):
    path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_apply=True,
        export_yup=True,
    )
    print(f"EXPORTED: {path}")


def build_f1_car():
    clear_scene()
    body = make_mat("BodyPrimary", (0.86, 0.06, 0.1), roughness=0.14, metallic=0.58, coat=1.0, coat_roughness=0.05)
    secondary = make_mat("BodySecondary", (0.10, 0.12, 0.16), roughness=0.26, metallic=0.40, coat=0.6)
    carbon = make_carbon_mat()
    rubber = make_mat("TireRubber", (0.045, 0.045, 0.052), roughness=0.90, metallic=0.03)
    ring = make_mat("TireRing", (0.95, 0.12, 0.22), roughness=0.26, metallic=0.22)
    rim = make_mat("RimMetal", (0.86, 0.89, 0.94), roughness=0.16, metallic=0.94)
    accent = make_mat("Accent", (0.98, 0.80, 0.08), roughness=0.20, metallic=0.48, coat=0.7)
    helmet = make_mat("Helmet", (0.98, 0.82, 0.08), roughness=0.12, metallic=0.35, coat=1.0, coat_roughness=0.04)
    glass = make_mat("Glass", (0.03, 0.06, 0.12), roughness=0.04, metallic=0.95, coat=1.0, coat_roughness=0.02)
    rain_light = make_mat("RainLight", (1.0, 0.08, 0.08), roughness=0.1, emission=(1.0, 0.08, 0.08), emission_strength=3.6)
    lcd = make_mat("CockpitLCD", (0.06, 0.85, 0.98), roughness=0.1, emission=(0.06, 0.85, 0.98), emission_strength=2.2)

    # Sculpted 2026 ground-effect monocoque, drop-nose & coke-bottle engine cover
    fuselage_sections = [
        (-2.26, 0.25, 0.44, 0.13, 0.04),
        (-1.90, 0.20, 0.56, 0.20, 0.12),
        (-1.40, 0.16, 0.74, 0.28, 0.18),
        (-0.88, 0.15, 0.88, 0.34, 0.18),
        (-0.38, 0.15, 0.94, 0.36, 0.15),
        (0.08,  0.15, 0.58, 0.38, 0.11),
        (0.62,  0.15, 0.56, 0.36, 0.08),
        (1.22,  0.14, 0.46, 0.27, 0.05),
        (1.92,  0.12, 0.33, 0.18, 0.04),
        (2.58,  0.11, 0.22, 0.12, 0.02),
        (2.76,  0.12, 0.18, 0.085, 0.00),
    ]
    add_loft("Fuselage", fuselage_sections, body, subsurf=1, segs=28)

    # Undercut sculpted sidepods with intake bezels, cooling gills & aero mirrors
    for side in (-1, 1):
        pod_sections = [
            (-1.86, 0.15, 0.32, 0.09, 0.04),
            (-1.32, 0.14, 0.46, 0.23, 0.16),
            (-0.78, 0.15, 0.55, 0.36, 0.20),
            (-0.18, 0.16, 0.58, 0.42, 0.18),
            (0.45,  0.18, 0.56, 0.39, 0.14),
            (0.70,  0.22, 0.51, 0.27, 0.05),
        ]
        pod = add_loft(f"Sidepod_{side}", pod_sections, body, subsurf=1, segs=24, bottom_flat=0.55)
        pod.location.y = side * 0.48
        # Intake lip bezel + recessed dark radiator duct
        add_box(f"IntakeLip_{side}", (0.10, 0.40, 0.26), (0.67, side * 0.54, 0.36), carbon, bevel=0.022)
        add_box(f"Intake_{side}", (0.06, 0.34, 0.20), (0.71, side * 0.54, 0.36), glass, bevel=0.015)
        # Sidepod aero stripe & gill louvres
        add_box(f"PodStripe_{side}", (1.42, 0.022, 0.048), (-0.25, side * 0.885, 0.39), accent, bevel=0.005)
        for idx_l, lx in enumerate((-0.08, -0.24, -0.40, -0.56, -0.72)):
            add_box(f"Louvre_{side}_{idx_l}", (0.055, 0.21, 0.022), (lx, side * 0.56, 0.565), glass, bevel=0.003, rot=(0, 0.16, 0))
        # Sculpted wing mirror + dual carbon stalks
        add_box(f"Mirror_{side}", (0.14, 0.21, 0.072), (0.64, side * 0.56, 0.635), body, bevel=0.022, subsurf=1)
        add_beam(f"MirrorStalkA_{side}", (0.62, side * 0.38, 0.54), (0.64, side * 0.53, 0.61), 0.013, carbon)
        add_beam(f"MirrorStalkB_{side}", (0.60, side * 0.48, 0.52), (0.63, side * 0.57, 0.60), 0.011, carbon)

    # Venturi ground-effect floor + edge wings + 5-strake diffuser
    add_box("Floor", (3.64, 1.88, 0.055), (-0.12, 0, 0.088), carbon, bevel=0.015)
    add_box("Diffuser", (0.58, 0.98, 0.17), (-2.00, 0, 0.165), carbon, bevel=0.02)
    for y in (-0.42, -0.21, 0.0, 0.21, 0.42):
        add_box(f"DiffFin_{y:.2f}", (0.54, 0.022, 0.155), (-2.04, y, 0.165), carbon, bevel=0.004)
    for side in (-1, 1):
        add_box(f"FloorEdge_{side}", (2.48, 0.055, 0.075), (-0.10, side * 0.92, 0.12), accent, bevel=0.01)
        add_box(f"FloorScroll_{side}", (0.45, 0.04, 0.16), (0.96, side * 0.88, 0.19), carbon, bevel=0.008, rot=(0, -0.18, 0))

    # Dorsal sharkfin, airbox roll-hoop, T-cam pod, titanium exhaust
    add_box("SharkFin", (1.46, 0.028, 0.34), (-1.18, 0, 0.72), secondary, bevel=0.008)
    add_box("AirboxCowl", (0.38, 0.28, 0.24), (-0.28, 0, 0.84), body, bevel=0.05, subsurf=1)
    add_box("AirboxHole", (0.09, 0.20, 0.16), (-0.10, 0, 0.83), glass, bevel=0.015)
    add_box("TCamStalk", (0.10, 0.04, 0.12), (-0.30, 0, 0.99), carbon, bevel=0.008)
    add_box("TCam", (0.16, 0.42, 0.042), (-0.30, 0, 1.06), accent, bevel=0.01)
    add_cyl("Exhaust", 0.072, 0.40, (-2.34, 0, 0.33), rim, rot=(0, math.pi / 2, 0), verts=24, bevel=0.008)
    add_cyl("ExhaustInner", 0.056, 0.42, (-2.35, 0, 0.33), carbon, rot=(0, math.pi / 2, 0), verts=20)

    # Cockpit opening, contoured headrest, steering wheel + LCD, sculpted helmet & curved tubular Halo
    add_box("Cockpit", (0.76, 0.44, 0.09), (0.20, 0, 0.54), carbon, bevel=0.02)
    add_box("Headrest", (0.24, 0.40, 0.14), (-0.06, 0, 0.62), secondary, bevel=0.03)
    add_box("WheelGrip", (0.04, 0.24, 0.12), (0.48, 0, 0.59), carbon, bevel=0.01)
    add_box("WheelLCD", (0.02, 0.12, 0.065), (0.46, 0, 0.60), lcd, bevel=0.004)
    add_sphere("Helmet", 0.205, (0.14, 0, 0.68), helmet, segs=32, rings=20, scale=(1.08, 0.95, 1.0))
    add_box("HelmetSpoiler", (0.10, 0.16, 0.045), (-0.04, 0, 0.72), accent, bevel=0.01)
    add_box("Visor", (0.15, 0.25, 0.078), (0.31, 0, 0.70), glass, bevel=0.022, subsurf=1)

    halo_pts = []
    for i in range(17):
        a = math.radians(-115 + (230.0 * i) / 16.0)
        hx = 0.20 + math.cos(a) * 0.42
        hy = math.sin(a) * 0.31
        hz = 0.76 - 0.04 * abs(math.sin(a))
        halo_pts.append((hx, hy, hz))
    add_tube("Halo", halo_pts, 0.032, carbon, segs=12)
    add_beam("HaloPillar", (0.61, 0, 0.54), (0.61, 0, 0.75), 0.030, carbon, segs=10)

    # 4-element cambered front wing + sculpted swept endplates & outer diveplanes
    add_box("FWMain", (0.50, 2.22, 0.042), (2.70, 0, 0.105), carbon, bevel=0.012, rot=(0, -0.06, 0))
    add_box("FWFlap1", (0.28, 2.16, 0.034), (2.54, 0, 0.155), body, bevel=0.01, rot=(0, -0.18, 0))
    add_box("FWFlap2", (0.22, 2.08, 0.030), (2.41, 0, 0.205), body, bevel=0.008, rot=(0, -0.28, 0))
    add_box("FWFlap3", (0.16, 1.98, 0.026), (2.30, 0, 0.248), accent, bevel=0.007, rot=(0, -0.36, 0))
    for side in (-1, 1):
        add_box(f"FWPylon_{side}", (0.16, 0.03, 0.14), (2.58, side * 0.11, 0.17), carbon, bevel=0.006)
        add_box(f"FWEnd_{side}", (0.68, 0.036, 0.30), (2.58, side * 1.11, 0.215), carbon, bevel=0.012, rot=(side * 0.14, 0, 0))
        add_box(f"FWDive_{side}", (0.36, 0.065, 0.022), (2.58, side * 1.15, 0.22), accent, bevel=0.004, rot=(0, -0.22, 0))
        # Swept rear wing endplates with slot
        add_box(f"RWEnd_{side}", (0.60, 0.036, 0.64), (-2.22, side * 0.785, 0.79), carbon, bevel=0.012)
        add_box(f"RWEndStripe_{side}", (0.48, 0.044, 0.06), (-2.22, side * 0.79, 0.94), accent, bevel=0.006)

    # Swan-neck rear wing + animated RWDRS flap + beam wing + recessed RainLight
    add_box("RWMain", (0.40, 1.56, 0.052), (-2.22, 0, 0.92), carbon, bevel=0.012, rot=(0, -0.14, 0))
    add_box("RWDRS", (0.26, 1.50, 0.046), (-2.31, 0, 1.07), body, bevel=0.01, rot=(0, -0.36, 0))
    add_box("BeamWing", (0.22, 1.32, 0.036), (-2.16, 0, 0.54), secondary, bevel=0.009, rot=(0, -0.12, 0))
    for side in (-1, 1):
        add_beam(f"RWPylon_{side}", (-2.12, side * 0.16, 0.50), (-2.22, side * 0.18, 0.93), 0.024, rim, segs=8)
    add_box("RainLight", (0.048, 0.085, 0.135), (-2.39, 0, 0.34), rain_light, bevel=0.01)

    # True V-shaped double-wishbone carbon suspension arms + pushrods
    for x_ax, span_x, hub_y, z_u, z_l in [(1.65, 0.24, 0.88, 0.44, 0.27), (-1.45, 0.22, 0.88, 0.46, 0.28)]:
        for side in (-1, 1):
            add_beam(f"WishUF_{x_ax}_{side}", (x_ax + span_x, side * 0.26, z_u), (x_ax, side * hub_y, z_u - 0.02), 0.019, carbon, segs=8)
            add_beam(f"WishUR_{x_ax}_{side}", (x_ax - span_x, side * 0.26, z_u), (x_ax, side * hub_y, z_u - 0.02), 0.019, carbon, segs=8)
            add_beam(f"WishLF_{x_ax}_{side}", (x_ax + span_x, side * 0.26, z_l), (x_ax, side * hub_y, z_l + 0.01), 0.020, carbon, segs=8)
            add_beam(f"WishLR_{x_ax}_{side}", (x_ax - span_x, side * 0.26, z_l), (x_ax, side * hub_y, z_l + 0.01), 0.020, carbon, segs=8)
            add_beam(f"Pushrod_{x_ax}_{side}", (x_ax - 0.05, side * 0.28, z_u + 0.06), (x_ax, side * hub_y, z_l + 0.04), 0.014, carbon, segs=8)

    add_detailed_wheels(1.65, -1.45, 0.98, 0.38, 0.41, 0.34, 0.44, rubber, rim, ring, accent, carbon)
    export_glb("f1_car.glb")


def build_gt_car():
    clear_scene()
    body = make_mat("BodyPrimary", (0.12, 0.42, 0.92), roughness=0.14, metallic=0.60, coat=1.0, coat_roughness=0.05)
    secondary = make_mat("BodySecondary", (0.10, 0.12, 0.16), roughness=0.28, metallic=0.40, coat=0.6)
    carbon = make_carbon_mat()
    rubber = make_mat("TireRubber", (0.045, 0.045, 0.052), roughness=0.90, metallic=0.03)
    ring = make_mat("TireRing", (0.95, 0.12, 0.22), roughness=0.28, metallic=0.22)
    rim = make_mat("RimMetal", (0.86, 0.89, 0.94), roughness=0.16, metallic=0.94)
    accent = make_mat("Accent", (0.98, 0.80, 0.08), roughness=0.20, metallic=0.48, coat=0.7)
    glass = make_mat("Glass", (0.03, 0.06, 0.12), roughness=0.04, metallic=0.96, coat=1.0)
    headlight = make_mat("Headlight", (1.0, 0.97, 0.80), roughness=0.08, emission=(1.0, 0.95, 0.72), emission_strength=3.2)
    taillight = make_mat("RainLight", (1.0, 0.08, 0.08), roughness=0.08, emission=(1.0, 0.08, 0.08), emission_strength=3.4)

    # High-res sculpted GT3 widebody coupe
    gt_sections = [
        (-2.32, 0.22, 0.62, 0.94, 0.08),
        (-1.68, 0.16, 0.86, 1.04, 0.16),
        (-0.88, 0.14, 1.02, 0.97, 0.12),
        (-0.20, 0.14, 1.06, 0.89, 0.10),
        (0.55,  0.14, 0.67, 0.93, 0.10),
        (1.42,  0.14, 0.57, 0.99, 0.14),
        (2.14,  0.14, 0.42, 0.88, 0.08),
        (2.38,  0.15, 0.34, 0.68, 0.04),
    ]
    add_loft("GTBody", gt_sections, body, subsurf=1, segs=28)

    canopy_sections = [
        (-1.18, 0.66, 0.91, 0.67, 0.08),
        (-0.35, 0.64, 1.07, 0.73, 0.10),
        (0.32,  0.62, 0.99, 0.71, 0.08),
        (0.76,  0.54, 0.69, 0.69, 0.04),
    ]
    add_loft("GTCanopy", canopy_sections, glass, subsurf=1, segs=24)

    add_box("Splitter", (0.64, 2.20, 0.052), (2.22, 0, 0.115), carbon, bevel=0.015)
    add_box("Grille", (0.10, 1.02, 0.18), (2.34, 0, 0.24), glass, bevel=0.02)
    add_box("HoodVent", (0.68, 1.12, 0.04), (1.35, 0, 0.585), secondary, bevel=0.015)
    for vx in (1.16, 1.34, 1.52):
        add_box(f"HoodSlat_{vx:.2f}", (0.045, 0.98, 0.025), (vx, 0, 0.605), carbon, bevel=0.004, rot=(0, -0.25, 0))
    add_box("Diffuser", (0.54, 1.66, 0.20), (-2.22, 0, 0.18), carbon, bevel=0.02)
    for y in (-0.54, -0.27, 0.0, 0.27, 0.54):
        add_box(f"DiffStrake_{y:.2f}", (0.48, 0.026, 0.185), (-2.25, y, 0.18), carbon, bevel=0.004)
    add_box("RearLightBar", (0.08, 1.76, 0.075), (-2.32, 0, 0.51), taillight, bevel=0.015)

    for side in (-1, 1):
        add_box(f"Skirt_{side}", (2.42, 0.14, 0.055), (0, side * 1.03, 0.13), carbon, bevel=0.01)
        add_box(f"Canard_{side}", (0.36, 0.15, 0.026), (2.10, side * 0.99, 0.26), accent, bevel=0.006, rot=(0, -0.25, 0))
        add_box(f"CanardU_{side}", (0.28, 0.12, 0.022), (2.06, side * 0.98, 0.34), carbon, bevel=0.005, rot=(0, -0.28, 0))
        # Twin projector LED headlights
        add_box(f"HeadlightPod_{side}", (0.14, 0.42, 0.105), (2.25, side * 0.68, 0.42), carbon, bevel=0.02)
        add_cyl(f"ProjA_{side}", 0.036, 0.08, (2.31, side * 0.60, 0.42), headlight, rot=(0, math.pi / 2, 0), verts=16)
        add_cyl(f"ProjB_{side}", 0.036, 0.08, (2.31, side * 0.74, 0.42), headlight, rot=(0, math.pi / 2, 0), verts=16)
        add_box(f"SideStripe_{side}", (2.06, 0.024, 0.062), (0, side * 1.045, 0.42), accent, bevel=0.005)
        add_box(f"Mirror_{side}", (0.16, 0.21, 0.088), (0.58, side * 0.93, 0.69), body, bevel=0.022, subsurf=1)
        add_cyl(f"Exhaust_{side}_a", 0.056, 0.28, (-2.36, side * 0.42, 0.22), rim, rot=(0, math.pi / 2, 0), verts=20)
        add_cyl(f"Exhaust_{side}_b", 0.056, 0.28, (-2.36, side * 0.57, 0.22), rim, rot=(0, math.pi / 2, 0), verts=20)

    # Swan-neck GT3 Rear Wing + RWDRS flap
    add_box("GTWing", (0.38, 2.08, 0.052), (-2.24, 0, 1.10), carbon, bevel=0.012, rot=(0, -0.14, 0))
    add_box("RWDRS", (0.20, 1.98, 0.044), (-2.32, 0, 1.16), accent, bevel=0.01, rot=(0, -0.32, 0))
    for side in (-1, 1):
        add_beam(f"GTPylon_{side}", (-2.12, side * 0.54, 0.62), (-2.24, side * 0.54, 1.12), 0.032, carbon, segs=10)
        add_box(f"GTEnd_{side}", (0.56, 0.038, 0.44), (-2.24, side * 1.05, 1.02), accent, bevel=0.012)

    add_detailed_wheels(1.42, -1.38, 0.99, 0.38, 0.41, 0.34, 0.42, rubber, rim, ring, accent, carbon)
    export_glb("gt_car.glb")


def build_rally_car():
    clear_scene()
    body = make_mat("BodyPrimary", (0.95, 0.45, 0.08), roughness=0.20, metallic=0.40, coat=0.9, coat_roughness=0.07)
    secondary = make_mat("BodySecondary", (0.11, 0.14, 0.20), roughness=0.32, metallic=0.30, coat=0.5)
    carbon = make_carbon_mat()
    rubber = make_mat("TireRubber", (0.055, 0.055, 0.064), roughness=0.94, metallic=0.03)
    ring = make_mat("TireRing", (0.98, 0.80, 0.08), roughness=0.32, metallic=0.22)
    rim = make_mat("RimMetal", (0.92, 0.93, 0.96), roughness=0.20, metallic=0.86)
    accent = make_mat("Accent", (0.98, 0.80, 0.08), roughness=0.22, metallic=0.38, coat=0.6)
    glass = make_mat("Glass", (0.04, 0.07, 0.13), roughness=0.05, metallic=0.92, coat=1.0)
    lamp = make_mat("FogLamp", (1.0, 0.96, 0.72), roughness=0.08, emission=(1.0, 0.95, 0.65), emission_strength=3.4)
    taillight = make_mat("RainLight", (1.0, 0.08, 0.08), roughness=0.08, emission=(1.0, 0.08, 0.08), emission_strength=3.2)

    rally_sections = [
        (-2.06, 0.24, 1.02, 0.91, 0.06),
        (-1.55, 0.20, 1.25, 0.99, 0.11),
        (-0.55, 0.20, 1.29, 0.93, 0.09),
        (0.28,  0.20, 1.23, 0.89, 0.08),
        (0.88,  0.20, 0.79, 0.97, 0.11),
        (1.68,  0.20, 0.69, 0.95, 0.10),
        (2.12,  0.22, 0.50, 0.81, 0.05),
    ]
    add_loft("RallyBody", rally_sections, body, subsurf=1, segs=28)

    glass_sections = [
        (-1.35, 0.80, 1.19, 0.79, 0.06),
        (-0.35, 0.80, 1.23, 0.81, 0.06),
        (0.32,  0.78, 1.17, 0.79, 0.06),
        (0.82,  0.74, 0.85, 0.77, 0.04),
    ]
    add_loft("RallyGlass", glass_sections, glass, subsurf=1, segs=24)

    add_box("SkidPlate", (4.24, 2.00, 0.13), (0.04, 0, 0.19), carbon, bevel=0.03)
    add_box("RoofScoop", (0.64, 0.44, 0.18), (-0.08, 0, 1.32), accent, bevel=0.035, subsurf=1)
    add_box("HoodVent", (0.86, 0.64, 0.042), (1.35, 0, 0.745), secondary, bevel=0.012)
    add_cyl("Antenna", 0.014, 0.54, (-0.85, 0, 1.52), carbon, rot=(0, -0.18, 0), verts=10)

    # Quad rally LED fog-light pod on hood nose
    add_box("LightPod", (0.26, 1.34, 0.19), (2.06, 0, 0.58), carbon, bevel=0.035, subsurf=1)
    for y in (-0.48, -0.16, 0.16, 0.48):
        add_cyl(f"FogRim_{y:.2f}", 0.125, 0.06, (2.15, y, 0.58), rim, rot=(0, math.pi / 2, 0), verts=22)
        add_cyl(f"Fog_{y:.2f}", 0.105, 0.08, (2.17, y, 0.58), lamp, rot=(0, math.pi / 2, 0), verts=22)

    for side in (-1, 1):
        add_box(f"ArchF_{side}", (1.04, 0.25, 0.36), (1.38, side * 0.96, 0.42), secondary, bevel=0.06, subsurf=1)
        add_box(f"ArchR_{side}", (1.06, 0.25, 0.38), (-1.38, side * 0.96, 0.44), secondary, bevel=0.06, subsurf=1)
        add_box(f"MudflapF_{side}", (0.045, 0.44, 0.34), (0.84, side * 0.96, 0.24), accent, bevel=0.008)
        add_box(f"Mudflap_{side}", (0.052, 0.48, 0.38), (-1.88, side * 0.96, 0.24), accent, bevel=0.01)
        add_box(f"Tail_{side}", (0.10, 0.42, 0.14), (-2.08, side * 0.66, 0.62), taillight, bevel=0.015)
        add_box(f"SideStripe_{side}", (1.88, 0.025, 0.075), (-0.10, side * 0.985, 0.56), accent, bevel=0.005)
        add_box(f"Mirror_{side}", (0.15, 0.19, 0.10), (0.62, side * 0.97, 0.88), body, bevel=0.022, subsurf=1)

    # Bi-plane WRC Roof Wing + RWDRS flap + twin rear exhausts
    add_box("Spoiler", (0.40, 1.84, 0.062), (-2.02, 0, 1.32), carbon, bevel=0.015, rot=(0, -0.12, 0))
    add_box("RWDRS", (0.24, 1.76, 0.048), (-2.08, 0, 1.44), accent, bevel=0.01, rot=(0, -0.28, 0))
    for side in (-1, 1):
        add_box(f"SpoilerEnd_{side}", (0.54, 0.042, 0.44), (-2.00, side * 0.92, 1.24), accent, bevel=0.012)
        add_cyl(f"Exhaust_{side}", 0.068, 0.30, (-2.12, side * 0.48, 0.24), rim, rot=(0, math.pi / 2, 0), verts=20)

    add_detailed_wheels(1.38, -1.38, 0.99, 0.39, 0.40, 0.36, 0.38, rubber, rim, ring, accent, carbon)
    export_glb("rally_car.glb")


def build_pit_garage():
    clear_scene()
    floor_tex = make_garage_floor_tex(512)
    screen_tex = make_telemetry_screen_tex(512, 192)
    wall = make_mat("GarageWall", (0.09, 0.11, 0.15), roughness=0.42, metallic=0.35, coat=0.25)
    steel = make_mat("SteelFrame", (0.24, 0.28, 0.34), roughness=0.28, metallic=0.82)
    floor = make_mat("GarageFloor", (0.12, 0.15, 0.20), roughness=0.24, metallic=0.18, coat=0.65, image=floor_tex, uv_scale=0.11)
    trim = make_mat("GarageTrim", (0.86, 0.07, 0.11), roughness=0.24, metallic=0.42, coat=0.7)
    light = make_mat("GarageLight", (0.94, 0.97, 1.0), roughness=0.08, emission=(0.94, 0.97, 1.0), emission_strength=3.2)
    screen = make_mat("TelemetryScreen", (0.06, 0.72, 0.95), roughness=0.12, emission=(0.12, 0.76, 1.0), emission_strength=1.5, image=screen_tex)
    rubber = make_mat("TireRubber", (0.045, 0.045, 0.052), roughness=0.90)
    cabinet = make_mat("ToolChest", (0.68, 0.07, 0.09), roughness=0.26, metallic=0.45, coat=0.6)
    yellow = make_mat("SafetyBollard", (0.96, 0.78, 0.08), roughness=0.28, metallic=0.30)
    carbon = make_carbon_mat()

    add_box("Floor", (10.2, 8.8, 0.16), (0, 0, 0.08), floor, bevel=0.02, uv_scale=0.11)
    add_box("BackWall", (10.2, 0.38, 4.3), (0, -4.2, 2.15), wall, bevel=0.04)
    add_box("LeftWall", (0.38, 8.8, 4.3), (-4.9, 0, 2.15), wall, bevel=0.04)
    add_box("RightWall", (0.38, 8.8, 4.3), (4.9, 0, 2.15), wall, bevel=0.04)
    add_box("Roof", (10.6, 9.2, 0.44), (0, 0, 4.4), carbon, bevel=0.05)
    add_box("Fascia", (10.6, 0.48, 0.56), (0, 4.42, 4.05), trim, bevel=0.04)
    # Recessed dark wall accent ribs
    for rx in (-3.2, -1.6, 0.0, 1.6, 3.2):
        add_box(f"WallRib_{rx}", (0.12, 0.08, 4.0), (rx, -3.98, 2.1), carbon, bevel=0.01)

    for sx in (-4.82, 4.82):
        add_box(f"Col_{sx}", (0.50, 0.50, 4.3), (sx, 4.2, 2.15), steel, bevel=0.03)
        add_cyl(f"Bollard_{sx}", 0.12, 0.92, (sx * 0.86, 4.55, 0.46), yellow, verts=18, bevel=0.02)

    for ly in (-2.2, 0.0, 2.2):
        add_box(f"Light_{ly}", (7.8, 0.36, 0.08), (0, ly, 4.14), light, bevel=0.01)
    add_box("AirBoom", (0.12, 4.4, 0.12), (0, 2.5, 3.72), steel, bevel=0.02)
    add_box("AirDrop", (0.08, 0.08, 1.15), (0, 4.0, 3.16), steel, bevel=0.01)

    # Framed telemetry monitor wall + rolling tool chests
    add_box("ScreenFrame", (3.85, 0.16, 1.55), (0, -3.92, 2.45), carbon, bevel=0.02)
    add_box("TelemetryPanel", (3.62, 0.08, 1.34), (0, -3.84, 2.45), screen, bevel=0.01)
    for sx, tag in ((-3.0, "L"), (3.0, "R")):
        add_box(f"Chest_{tag}", (2.1, 0.86, 1.05), (sx, -3.55, 0.68), cabinet, bevel=0.03)
        for dz in (0.38, 0.62, 0.86, 1.06):
            add_box(f"DrawerPull_{tag}_{dz}", (1.85, 0.05, 0.04), (sx, -3.11, dz), steel, bevel=0.008)

    # Dual spare-tire racks with rounded revolved tyres
    for sx in (-4.1, 4.1):
        add_box(f"RackBack_{sx}", (0.72, 2.35, 1.92), (sx, 1.4, 1.02), steel, bevel=0.02)
        for ty in (0.75, 1.95):
            for tz in (0.48, 0.90, 1.32):
                add_revolved_tire(f"StackTire_{sx}_{ty}_{tz}", 0.36, 0.34, rubber, segs=22).location = (sx, ty, tz)

    export_glb("pit_garage.glb")


def build_track_gantry():
    clear_scene()
    steel = make_mat("Steel", (0.58, 0.63, 0.70), roughness=0.26, metallic=0.86)
    dark = make_mat("Housing", (0.07, 0.08, 0.11), roughness=0.38, metallic=0.45)
    banner = make_mat("Banner", (0.86, 0.07, 0.11), roughness=0.24, metallic=0.38, coat=0.6)
    red_light = make_mat("StartLight", (1.0, 0.08, 0.08), roughness=0.08, emission=(1.0, 0.08, 0.08), emission_strength=3.6)
    green_strip = make_mat("GreenStrip", (0.12, 0.92, 0.38), roughness=0.08, emission=(0.12, 0.92, 0.38), emission_strength=2.6)

    for sy in (-16.2, 16.2):
        add_box(f"PillarBase_{sy}", (2.2, 1.9, 0.72), (0, sy, 0.36), dark, bevel=0.05)
        add_box(f"PillarA_{sy}", (0.56, 0.56, 8.3), (-0.48, sy, 4.15), steel, bevel=0.03)
        add_box(f"PillarB_{sy}", (0.56, 0.56, 8.3), (0.48, sy, 4.15), steel, bevel=0.03)
        for hz in (1.8, 3.6, 5.4, 7.2):
            add_box(f"Brace_{sy}_{hz}", (1.08, 0.42, 0.22), (0, sy, hz), steel, bevel=0.02)
            add_beam(f"Diag_{sy}_{hz}", (-0.48, sy, hz - 1.6), (0.48, sy, hz), 0.07, steel, segs=8)

    add_box("TrussTop", (1.65, 33.8, 0.36), (0, 0, 8.0), steel, bevel=0.03)
    add_box("TrussBot", (1.65, 33.8, 0.36), (0, 0, 6.1), steel, bevel=0.03)
    add_box("Crossbar", (1.24, 32.8, 1.54), (0, 0, 7.05), banner, bevel=0.05)
    for y in (-13.5, -9.0, -4.5, 0.0, 4.5, 9.0, 13.5):
        add_box(f"Vert_{y}", (1.48, 0.28, 1.92), (0, y, 7.05), steel, bevel=0.02)
        if y < 13.5:
            add_beam(f"TrussDiag_{y}", (0.72, y, 6.15), (0.72, y + 4.5, 7.95), 0.06, steel, segs=8)
            add_beam(f"TrussDiagB_{y}", (-0.72, y, 7.95), (-0.72, y + 4.5, 6.15), 0.06, steel, segs=8)

    # Detailed FIA 5-column start-light pods with sun visors
    add_box("LightBar", (0.98, 7.6, 1.38), (0.95, 0, 5.82), dark, bevel=0.04)
    add_box("GreenEdge", (0.14, 7.4, 0.14), (1.42, 0, 6.52), green_strip, bevel=0.01)
    for y in (-2.6, -1.3, 0.0, 1.3, 2.6):
        add_box(f"Pod_{y}", (0.42, 0.72, 1.16), (1.35, y, 5.82), dark, bevel=0.025)
        add_box(f"Visor_{y}", (0.34, 0.74, 0.06), (1.58, y, 6.40), dark, bevel=0.01)
        for lz in (5.52, 6.12):
            add_cyl(f"LensBezel_{y}_{lz}", 0.24, 0.10, (1.52, y, lz), steel, rot=(0, math.pi / 2, 0), verts=20)
            add_sphere(f"Light_{y}_{lz}", 0.21, (1.55, y, lz), red_light, segs=18, rings=12)

    export_glb("track_gantry.glb")


if __name__ == "__main__":
    build_f1_car()
    build_gt_car()
    build_rally_car()
    build_pit_garage()
    build_track_gantry()
    print("ALL 5 BLENDER ASSETS UPGRADED AND EXPORTED.")
