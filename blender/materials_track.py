"""
materials_track.py
Shared Blender 4.x/5.x glTF-ready Principled BSDF PBR shaders for all circuits & rally stages.
Packed procedural / base-color materials with realistic roughness tuned for dynamic weather overrides.
"""
import bpy


def _get_or_create_principled(name, base_color, roughness=0.8, metallic=0.0, coat=0.0):
    existing = bpy.data.materials.get(name)
    if existing:
        return existing
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None:
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    return mat


def build_track_materials(biome="ardennes_forest"):
    """Return dict mapping exact named mesh roles to glTF-safe Principled BSDF materials."""
    grass_col = {
        "ardennes_forest": (0.09, 0.21, 0.08),
        "royal_park": (0.11, 0.24, 0.09),
        "street_harbour": (0.28, 0.29, 0.30),
        "finnish_forest": (0.10, 0.19, 0.07),
    }.get(biome, (0.10, 0.22, 0.08))

    terrain_col = {
        "ardennes_forest": (0.07, 0.16, 0.06),
        "royal_park": (0.09, 0.19, 0.07),
        "street_harbour": (0.34, 0.35, 0.37),
        "finnish_forest": (0.08, 0.15, 0.06),
    }.get(biome, (0.08, 0.17, 0.07))

    return {
        "Track_Asphalt": _get_or_create_principled("Mat_Track_Asphalt", (0.055, 0.058, 0.065), roughness=0.82),
        "Track_Kerb_L": _get_or_create_principled("Mat_Track_Kerb_L", (0.76, 0.08, 0.07), roughness=0.58),
        "Track_Kerb_R": _get_or_create_principled("Mat_Track_Kerb_R", (0.88, 0.88, 0.90), roughness=0.55),
        "Track_Runoff_Asphalt": _get_or_create_principled("Mat_Track_Runoff", (0.11, 0.12, 0.14), roughness=0.86),
        "Track_Gravel": _get_or_create_principled("Mat_Track_Gravel", (0.46, 0.38, 0.27), roughness=0.95),
        "Track_Grass": _get_or_create_principled("Mat_Track_Grass", grass_col, roughness=0.92),
        "Track_Dirt": _get_or_create_principled("Mat_Track_Dirt", (0.30, 0.22, 0.14), roughness=0.94),
        "Track_PitLane": _get_or_create_principled("Mat_Track_PitLane", (0.07, 0.075, 0.085), roughness=0.78),
        "Track_PitBoxes": _get_or_create_principled("Mat_Track_PitBoxes", (0.16, 0.17, 0.20), roughness=0.65),
        "Barrier_Wall": _get_or_create_principled("Mat_Barrier_Wall", (0.58, 0.60, 0.64), roughness=0.45, metallic=0.65),
        "Catch_Fence": _get_or_create_principled("Mat_Catch_Fence", (0.28, 0.30, 0.34), roughness=0.5, metallic=0.7),
        "Terrain_Base": _get_or_create_principled("Mat_Terrain_Base", terrain_col, roughness=0.96),
        "Track_Collision": _get_or_create_principled("Mat_Track_Collision", (0.5, 0.5, 0.5), roughness=1.0),
    }
