"""Transform-applied glTF 2.0 (GLB, Y-up, Draco) exporter."""
from pathlib import Path
import bpy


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
