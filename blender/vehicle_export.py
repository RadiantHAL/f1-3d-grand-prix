"""Draco-compressed glTF 2.0 exporter + vehicle metadata & manifest updater."""

from __future__ import annotations

import json
import os
from typing import Any, Dict, List

import bpy

from vehicle_base import compute_world_bounds, count_hierarchy_tris
from vehicle_config import F1CarSpec


def _export_selected_glb(filepath: str, draco_level: int = 6) -> float:
    os.makedirs(os.path.dirname(filepath), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=draco_level,
        export_draco_position_quantization=14,
        export_draco_normal_quantization=10,
        export_draco_texcoord_quantization=12,
        export_extras=True,
    )
    return os.path.getsize(filepath) / (1024.0 * 1024.0)


def _select_hierarchy(root: bpy.types.Object) -> List[bpy.types.Object]:
    bpy.ops.object.select_all(action="DESELECT")
    objs = [root] + list(root.children_recursive)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = root
    return objs


def export_lod_hierarchy(root: bpy.types.Object, filepath: str, restore_names: bool = False) -> Dict[str, Any]:
    """Export hierarchy cleanly with canonical node names stripped of LOD suffix."""
    objs = [root] + list(root.children_recursive)
    orig_names = {o: o.name for o in objs}
    temp_swaps: List[tuple] = []

    try:
        # Temporarily rename LOD duplicates to exact canonical names for glTF export
        for o in objs:
            want = o.get("export_name")
            if want and o.name != want:
                existing = bpy.data.objects.get(want)
                if existing is not None and existing is not o:
                    placeholder = f"__HOLD__{want}__{id(existing)}"
                    temp_swaps.append((existing, existing.name))
                    existing.name = placeholder
                o.name = want

        tris = count_hierarchy_tris(root)
        _select_hierarchy(root)
        size_mb = _export_selected_glb(filepath)
        return {"path": filepath, "tris": tris, "size_mb": round(size_mb, 4)}
    finally:
        for o, orig in orig_names.items():
            o.name = orig
        for existing, orig in reversed(temp_swaps):
            existing.name = orig


def export_collision_glb(col_obj: bpy.types.Object, filepath: str) -> Dict[str, Any]:
    bpy.ops.object.select_all(action="DESELECT")
    col_obj.select_set(True)
    bpy.context.view_layer.objects.active = col_obj
    size_mb = _export_selected_glb(filepath, draco_level=4)
    tris = sum(max(0, len(p.vertices) - 2) for p in col_obj.data.polygons)
    return {"path": filepath, "tris": tris, "size_mb": round(size_mb, 4)}


def write_vehicle_metadata(
    spec: F1CarSpec,
    out_dir: str,
    chassis_root: bpy.types.Object,
    lod_stats: Dict[str, Dict[str, Any]],
    collision_stats: Dict[str, Any],
) -> str:
    bpy.context.view_layer.update()
    meshes = [o for o in chassis_root.children_recursive if o.type == "MESH"]
    vmin, vmax = compute_world_bounds(meshes)
    measured = {
        "length_m": round(vmax.x - vmin.x, 4),
        "width_m": round(vmax.y - vmin.y, 4),
        "height_m": round(vmax.z - vmin.z, 4),
        "ground_min_y_gltf": round(vmin.z, 4),  # Blender Z == glTF Y
    }
    meta = {
        "id": spec.id,
        "displayName": spec.display_name,
        "teamLabel": spec.team_label,
        "number": spec.number,
        "category": spec.category,
        "specClass": getattr(spec, "spec_class", "F1"),
        "year": spec.year,
        "coordinates": {
            "forward": "+X",
            "up": "+Y",
            "left": "+Z",
            "groundY": 0.0,
            "units": "meters",
        },
        "dimensionsSpec": {
            "length": spec.length,
            "width": spec.width,
            "height": spec.height,
            "wheelbase": spec.wheelbase,
            "frontTrack": spec.front_track,
            "rearTrack": spec.rear_track,
            "wheelRadius": spec.wheel_radius,
            "frontTireWidth": spec.front_tire_width,
            "rearTireWidth": spec.rear_tire_width,
        },
        "dimensionsMeasured": measured,
        "aeroConfig": (
            {
                "noseStyle": spec.nose_style,
                "sidepodStyle": spec.sidepod_style,
                "sidepodInletStyle": spec.sidepod_inlet_style,
                "engineCoverStyle": spec.engine_cover_style,
                "airboxShape": spec.airbox_shape,
                "frontSuspension": spec.front_suspension,
                "rearSuspension": spec.rear_suspension,
                "rearWingStyle": spec.rear_wing_style,
                "frontWingElements": spec.front_wing_elements,
                "coolingGills": spec.cooling_gills,
            }
            if spec.category == "f1"
            else {
                "specClass": getattr(spec, "spec_class", spec.category.upper()),
                "layout": getattr(spec, "layout", getattr(spec, "body_style", "standard")),
                "wingStyle": getattr(spec, "wing_style", "standard"),
                "roofScoop": getattr(spec, "roof_scoop", False),
                "surfaceTire": getattr(spec, "surface_tire", "slick"),
            }
        ),
        "performance": {
            "topSpeedKmh": spec.top_speed_kmh,
            "downforceRating": spec.downforce_rating,
            "massKg": spec.mass_kg,
        },
        "assets": {
            "lod0": f"/models/vehicles/{spec.category}/{spec.id}_lod0.glb",
            "lod1": f"/models/vehicles/{spec.category}/{spec.id}_lod1.glb",
            "lod2": f"/models/vehicles/{spec.category}/{spec.id}_lod2.glb",
            "collision": f"/models/vehicles/{spec.category}/{spec.id}_collision.glb",
            "meta": f"/models/vehicles/{spec.category}/{spec.id}_meta.json",
            "validation": f"/models/vehicles/{spec.category}/{spec.id}_validation.json",
        },
        "stats": {
            "lod0": {"tris": lod_stats["lod0"]["tris"], "sizeMb": lod_stats["lod0"]["size_mb"]},
            "lod1": {"tris": lod_stats["lod1"]["tris"], "sizeMb": lod_stats["lod1"]["size_mb"]},
            "lod2": {"tris": lod_stats["lod2"]["tris"], "sizeMb": lod_stats["lod2"]["size_mb"]},
            "collision": {"tris": collision_stats["tris"], "sizeMb": collision_stats["size_mb"]},
        },
    }
    meta_path = os.path.join(out_dir, f"{spec.id}_meta.json")
    with open(meta_path, "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2)
    return meta_path


def update_manifest(manifest_path: str, entry: Dict[str, Any]) -> None:
    os.makedirs(os.path.dirname(manifest_path), exist_ok=True)
    if os.path.exists(manifest_path):
        with open(manifest_path, "r", encoding="utf-8") as f:
            manifest = json.load(f)
    else:
        manifest = {
            "version": 1,
            "coordinateSystem": {"forward": "+X", "up": "+Y", "left": "+Z", "groundY": 0.0, "units": "meters"},
            "vehicles": [],
        }
    vehicles = [v for v in manifest.get("vehicles", []) if v.get("id") != entry["id"]]
    vehicles.append(entry)
    vehicles.sort(key=lambda v: (v.get("category", "z"), v.get("id", "")))
    manifest["vehicles"] = vehicles
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)
