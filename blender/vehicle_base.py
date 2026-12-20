"""Core Blender helpers and universal coordinate conventions for vehicles.

Blender coordinate convention (converted cleanly by export_yup=True):
  +X = forward, -X = rear, +Z = up, -Y = left, +Y = right, Z = 0.000 ground.
After glTF export_yup=True:
  +X = forward, -X = rear, +Y = up, +Z = left, -Z = right, Y = 0.000 ground.
"""

from __future__ import annotations

from typing import Iterable, List, Optional, Tuple
import math

import bmesh
import bpy
from mathutils import Matrix, Vector


def clear_scene() -> None:
    """Reset the current Blender file cleanly without touching user defaults."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0


def ensure_collection(name: str, parent: Optional[bpy.types.Collection] = None) -> bpy.types.Collection:
    if name in bpy.data.collections:
        return bpy.data.collections[name]
    col = bpy.data.collections.new(name)
    if parent is None:
        bpy.context.scene.collection.children.link(col)
    else:
        parent.children.link(col)
    return col


def link_to_collection(obj: bpy.types.Object, col: bpy.types.Collection) -> None:
    for existing in list(obj.users_collection):
        existing.objects.unlink(obj)
    col.objects.link(obj)


def create_empty(
    name: str,
    location: Tuple[float, float, float] = (0.0, 0.0, 0.0),
    parent: Optional[bpy.types.Object] = None,
    col: Optional[bpy.types.Collection] = None,
    display_size: float = 0.12,
) -> bpy.types.Object:
    empty = bpy.data.objects.new(name, None)
    empty.empty_display_type = "PLAIN_AXES"
    empty.empty_display_size = display_size
    empty.location = Vector(location)
    if col is not None:
        col.objects.link(empty)
    else:
        bpy.context.scene.collection.objects.link(empty)
    if parent is not None:
        empty.parent = parent
    return empty


def create_mesh_object(
    name: str,
    bm: bmesh.types.BMesh,
    material: Optional[bpy.types.Material] = None,
    parent: Optional[bpy.types.Object] = None,
    col: Optional[bpy.types.Collection] = None,
    smooth: bool = True,
    location: Tuple[float, float, float] = (0.0, 0.0, 0.0),
    ensure_uv: bool = True,
) -> bpy.types.Object:
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    if smooth:
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    mesh.update()

    if ensure_uv and len(mesh.uv_layers) == 0 and len(mesh.vertices) > 0:
        generate_box_uv(mesh, scale=0.35)

    obj = bpy.data.objects.new(name, mesh)
    obj.location = Vector(location)
    if col is not None:
        col.objects.link(obj)
    else:
        bpy.context.scene.collection.objects.link(obj)

    if material is not None:
        if len(obj.data.materials) == 0:
            obj.data.materials.append(material)
        else:
            obj.data.materials[0] = material

    if parent is not None:
        obj.parent = parent

    return obj


def generate_box_uv(mesh: bpy.types.Mesh, scale: float = 0.25) -> None:
    """Fast deterministic tri-planar/box UV projection in object space."""
    if not mesh.loops:
        return
    uv_layer = mesh.uv_layers.new(name="UVMap")
    uv_data = uv_layer.data
    verts = mesh.vertices
    for poly in mesh.polygons:
        nx, ny, nz = abs(poly.normal.x), abs(poly.normal.y), abs(poly.normal.z)
        for li in poly.loop_indices:
            co = verts[mesh.loops[li].vertex_index].co
            if nz >= nx and nz >= ny:
                u, v = co.x * scale, co.y * scale
            elif nx >= ny:
                u, v = co.y * scale, co.z * scale
            else:
                u, v = co.x * scale, co.z * scale
            uv_data[li].uv = (u, v)


def generate_body_uv(mesh: bpy.types.Mesh, length: float = 5.6, width: float = 2.0) -> None:
    """Clean top/side normalized UV map mapped onto [0, 1] for livery textures.

    U = longitudinal position (0 = rear -X, 1 = nose +X).
    V = lateral position across car (0 = right +Y, 0.5 = center, 1 = left -Y).
    """
    if not mesh.loops:
        return
    uv_layer = mesh.uv_layers.get("UVMap") or mesh.uv_layers.new(name="UVMap")
    uv_data = uv_layer.data
    verts = mesh.vertices
    half_l = max(length * 0.5, 0.5)
    half_w = max(width * 0.5, 0.5)
    for li, loop in enumerate(mesh.loops):
        co = verts[loop.vertex_index].co
        u = (co.x + half_l) / (2.0 * half_l)
        v = 0.5 - (co.y / (2.0 * half_w))
        uv_data[li].uv = (max(0.0, min(1.0, u)), max(0.0, min(1.0, v)))


def join_objects(
    objs: List[bpy.types.Object],
    target_name: str,
    parent: Optional[bpy.types.Object] = None,
    col: Optional[bpy.types.Collection] = None,
) -> Optional[bpy.types.Object]:
    valid = [o for o in objs if o is not None and o.type == "MESH"]
    if not valid:
        return None
    if len(valid) == 1:
        obj = valid[0]
        obj.name = target_name
        obj.data.name = target_name
        if parent is not None:
            obj.parent = parent
        if col is not None:
            link_to_collection(obj, col)
        return obj

    bpy.ops.object.select_all(action="DESELECT")
    for o in valid:
        o.select_set(True)
    bpy.context.view_layer.objects.active = valid[0]
    bpy.ops.object.join()
    joined = bpy.context.view_layer.objects.active
    joined.name = target_name
    joined.data.name = target_name
    if parent is not None:
        joined.parent = parent
    if col is not None:
        link_to_collection(joined, col)
    return joined


def set_parent_keep_transform(child: bpy.types.Object, parent: bpy.types.Object) -> None:
    world = child.matrix_world.copy()
    child.parent = parent
    child.matrix_parent_inverse = parent.matrix_world.inverted()
    child.matrix_world = world


def mirror_y_vec(v: Tuple[float, float, float]) -> Tuple[float, float, float]:
    """Mirror across center plane (Y=0) in Blender coordinates."""
    return (v[0], -v[1], v[2])


def count_mesh_tris(obj: bpy.types.Object) -> int:
    if obj.type != "MESH" or obj.data is None:
        return 0
    return sum(max(0, len(p.vertices) - 2) for p in obj.data.polygons)


def count_hierarchy_tris(root: bpy.types.Object) -> int:
    total = count_mesh_tris(root)
    for child in root.children_recursive:
        total += count_mesh_tris(child)
    return total


def b_wheel_centers(wheelbase: float, front_track: float, rear_track: float, wheel_radius: float):
    """Return wheel center positions in Blender Z-up coordinates.

    Left = -Y (becomes +Z in glTF), Right = +Y (becomes -Z in glTF).
    """
    half_wb = wheelbase * 0.5
    return {
        "FL": (half_wb, -front_track * 0.5, wheel_radius),
        "FR": (half_wb, front_track * 0.5, wheel_radius),
        "RL": (-half_wb, -rear_track * 0.5, wheel_radius),
        "RR": (-half_wb, rear_track * 0.5, wheel_radius),
    }


def compute_world_bounds(objs: Iterable[bpy.types.Object]) -> Tuple[Vector, Vector]:
    """World-space min/max bounding box across mesh objects."""
    xs: List[float] = []
    ys: List[float] = []
    zs: List[float] = []
    for obj in objs:
        if obj.type != "MESH" or not obj.data.vertices:
            continue
        mw = obj.matrix_world
        for corner in obj.bound_box:
            wc = mw @ Vector(corner)
            xs.append(wc.x)
            ys.append(wc.y)
            zs.append(wc.z)
    if not xs:
        return Vector((0, 0, 0)), Vector((0, 0, 0))
    return Vector((min(xs), min(ys), min(zs))), Vector((max(xs), max(ys), max(zs)))


def ensure_cylinder_between(
    bm: bmesh.types.BMesh,
    p0: Tuple[float, float, float],
    p1: Tuple[float, float, float],
    r0: float,
    r1: Optional[float] = None,
    segments: int = 12,
    flatten_z: float = 1.0,
) -> None:
    """Append an aerodynamic teardrop/flattened tube segment between p0 and p1."""
    v0 = Vector(p0)
    v1 = Vector(p1)
    delta = v1 - v0
    length = delta.length
    if length < 1e-5:
        return
    if r1 is None:
        r1 = r0

    axis = delta.normalized()
    ref = Vector((0.0, 0.0, 1.0)) if abs(axis.z) < 0.9 else Vector((1.0, 0.0, 0.0))
    t1 = axis.cross(ref).normalized()
    t2 = axis.cross(t1).normalized()

    ring0 = []
    ring1 = []
    for i in range(segments):
        ang = (2.0 * math.pi * i) / segments
        ca = math.cos(ang)
        sa = math.sin(ang) * flatten_z
        # Subtle teardrop trailing-edge taper
        te_scale = 1.0 + 0.15 * max(0.0, -ca)
        offset0 = (t1 * (ca * te_scale) + t2 * sa) * r0
        offset1 = (t1 * (ca * te_scale) + t2 * sa) * r1
        ring0.append(bm.verts.new(v0 + offset0))
        ring1.append(bm.verts.new(v1 + offset1))

    for i in range(segments):
        ni = (i + 1) % segments
        try:
            bm.faces.new((ring0[i], ring0[ni], ring1[ni], ring1[i]))
        except ValueError:
            pass
    try:
        bm.faces.new(list(reversed(ring0)))
        bm.faces.new(ring1)
    except ValueError:
        pass
