"""Transform-applied glTF 2.0 (GLB, Y-up, Draco) exporter."""
import subprocess
from pathlib import Path
import bpy

COMPRESSOR = Path(__file__).resolve().parent / "compress_glb.mjs"


def export_collision_glb(objs: list, path: Path) -> None:
    """Positions and node names only, Draco-compressed with fine quantisation."""
    bpy.ops.object.select_all(action="DESELECT")
    valid = [o for o in objs if o is not None]
    if not valid:
        return
    for o in valid:
        o.select_set(True)
    bpy.context.view_layer.objects.active = valid[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        use_selection=True,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_texcoords=False,
        export_normals=False,
        export_materials="NONE",
    )
    subprocess.run(["node", str(COMPRESSOR), str(path)], check=True)


def export_glb(objs: list, path: Path, try_draco: bool = True) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    valid = [o for o in objs if o is not None]
    if not valid:
        return
    for o in valid:
        o.select_set(True)
    bpy.context.view_layer.objects.active = valid[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    kwargs = dict(
        filepath=str(path),
        use_selection=True,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
    )
    if try_draco:
        try:
            bpy.ops.export_scene.gltf(
                **kwargs,
                export_draco_mesh_compression_enable=True,
                export_draco_mesh_compression_level=6,
            )
            return
        except Exception:
            pass
    bpy.ops.export_scene.gltf(**kwargs)
