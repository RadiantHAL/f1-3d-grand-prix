"""Core Blender mesh and road-ribbon geometry builder."""
import bpy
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
    verts = []
    uvs = []
    faces = []
    for f in sub:
        ol = offset_left(f) if callable(offset_left) else float(offset_left)
        orr = offset_right(f) if callable(offset_right) else float(offset_right)
        dz_l = lateral_z_offset(ol, f["bank_rad"], f["camber_rad"]) + z_offset_l
        dz_r = lateral_z_offset(orr, f["bank_rad"], f["camber_rad"]) + z_offset_r
        verts.append((f["x"] + f["nx"] * ol, f["y"] + f["ny"] * ol, f["z"] + dz_l))
        verts.append((f["x"] + f["nx"] * orr, f["y"] + f["ny"] * orr, f["z"] + dz_r))
        uvs.append((0.0, f["s"] * v_scale))
        uvs.append((1.0, f["s"] * v_scale))
    m = len(sub)
    segs = m if local_closed else m - 1
    for i in range(segs):
        a = i * 2
        b = ((i + 1) % m) * 2
        faces.append((a, b, b + 1, a + 1))
    return make_mesh_object(name, verts, faces, material, uvs)
