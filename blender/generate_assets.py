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
    build_pit_garage()
    build_track_gantry()
    print("ALL BLENDER ASSETS UPGRADED AND EXPORTED.")
