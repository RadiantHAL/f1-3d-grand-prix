"""Shared PBR Principled BSDF material library for Blender 5.3.1 vehicles.

Uses Blender 5.3.1 socket names (`Coat Weight`, `Coat Roughness`,
`Specular IOR Level`, `Emission Color`, `Emission Strength`).
"""

from __future__ import annotations

from typing import Dict, Optional, Tuple

import bpy

from vehicle_config import F1CarSpec, RGBA


def _make_bsdf(name: str):
    if name in bpy.data.materials:
        mat = bpy.data.materials[name]
    else:
        mat = bpy.data.materials.new(name=name)
        mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (400, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (80, 0)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat, nt, bsdf


def _set_input(node, names: Tuple[str, ...], value) -> None:
    for n in names:
        if n in node.inputs:
            node.inputs[n].default_value = value
            return


def build_pbr_material(
    name: str,
    color: RGBA,
    metallic: float = 0.0,
    roughness: float = 0.4,
    coat_weight: float = 0.0,
    coat_roughness: float = 0.08,
    alpha: float = 1.0,
    emission: Optional[RGBA] = None,
    emission_strength: float = 0.0,
    image: Optional[bpy.types.Image] = None,
) -> bpy.types.Material:
    mat, nt, bsdf = _make_bsdf(name)
    _set_input(bsdf, ("Base Color",), color)
    _set_input(bsdf, ("Metallic",), metallic)
    _set_input(bsdf, ("Roughness",), roughness)
    _set_input(bsdf, ("Coat Weight", "Clearcoat"), coat_weight)
    _set_input(bsdf, ("Coat Roughness", "Clearcoat Roughness"), coat_roughness)
    _set_input(bsdf, ("Specular IOR Level", "Specular"), 0.52)
    _set_input(bsdf, ("Alpha",), alpha)

    if alpha < 0.999:
        if hasattr(mat, "blend_method"):
            mat.blend_method = "BLEND"

    if emission is not None and emission_strength > 0.0:
        _set_input(bsdf, ("Emission Color", "Emission"), emission)
        _set_input(bsdf, ("Emission Strength",), emission_strength)

    if image is not None:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.location = (-300, 120)
        tex.image = image
        tex.interpolation = "Linear"
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])

    return mat


def create_vehicle_materials(spec: F1CarSpec, livery_image: Optional[bpy.types.Image] = None) -> Dict[str, bpy.types.Material]:
    """Build complete PBR material dictionary for one vehicle."""
    prefix = f"Mat_{spec.id}"
    mats: Dict[str, bpy.types.Material] = {}

    # Main painted livery bodywork (Coat Weight = 1.0 on glossy paints; matte on Red Bull)
    is_matte = spec.paint_roughness >= 0.40
    mats["livery"] = build_pbr_material(
        f"{prefix}_Livery",
        color=spec.primary_color,
        metallic=spec.metallic_paint,
        roughness=spec.paint_roughness,
        coat_weight=0.08 if is_matte else 1.0,
        coat_roughness=0.35 if is_matte else 0.05,
        image=livery_image,
    )

    mats["paint_primary"] = build_pbr_material(
        f"{prefix}_Primary",
        color=spec.primary_color,
        metallic=spec.metallic_paint,
        roughness=spec.paint_roughness,
        coat_weight=0.85,
        coat_roughness=0.07,
    )
    mats["paint_secondary"] = build_pbr_material(
        f"{prefix}_Secondary",
        color=spec.secondary_color,
        metallic=0.25,
        roughness=0.26,
        coat_weight=0.55,
        coat_roughness=0.10,
    )
    mats["paint_accent"] = build_pbr_material(
        f"{prefix}_Accent",
        color=spec.accent_color,
        metallic=0.30,
        roughness=0.18,
        coat_weight=0.88,
        coat_roughness=0.06,
    )
    mats["paint_stripe"] = build_pbr_material(
        f"{prefix}_Stripe",
        color=spec.stripe_color,
        metallic=0.15,
        roughness=0.19,
        coat_weight=0.82,
        coat_roughness=0.07,
    )

    # Structural & aero satin exposed carbon fiber
    mats["carbon"] = build_pbr_material(
        f"{prefix}_Carbon",
        color=(0.042, 0.046, 0.052, 1.0),
        metallic=0.18,
        roughness=0.35,
        coat_weight=0.25,
        coat_roughness=0.18,
    )
    mats["carbon_matte"] = build_pbr_material(
        f"{prefix}_CarbonMatte",
        color=(0.032, 0.034, 0.039, 1.0),
        metallic=0.08,
        roughness=0.52,
        coat_weight=0.10,
        coat_roughness=0.35,
    )

    # Metals
    mats["titanium"] = build_pbr_material(
        f"{prefix}_Titanium",
        color=(0.50, 0.48, 0.45, 1.0),
        metallic=0.92,
        roughness=0.28,
    )
    mats["exhaust"] = build_pbr_material(
        f"{prefix}_Exhaust",
        color=(0.36, 0.30, 0.26, 1.0),
        metallic=0.95,
        roughness=0.32,
        emission=(0.25, 0.08, 0.02, 1.0),
        emission_strength=0.15,
    )
    mats["rim_metal"] = build_pbr_material(
        f"{prefix}_Rim",
        color=(0.14, 0.15, 0.17, 1.0),
        metallic=0.88,
        roughness=0.26,
    )
    mats["wheel_nut"] = build_pbr_material(
        f"{prefix}_WheelNut",
        color=spec.accent_color,
        metallic=0.85,
        roughness=0.22,
    )
    mats["brake_disc"] = build_pbr_material(
        f"{prefix}_BrakeDisc",
        color=(0.22, 0.22, 0.24, 1.0),
        metallic=0.72,
        roughness=0.42,
    )
    mats["brake_caliper"] = build_pbr_material(
        f"{prefix}_Caliper",
        color=(0.76, 0.16, 0.08, 1.0) if spec.id != "mercedes_w16" else (0.08, 0.72, 0.68, 1.0),
        metallic=0.68,
        roughness=0.26,
        coat_weight=0.65,
    )

    # Rubber & tyres
    mats["tire_rubber"] = build_pbr_material(
        f"{prefix}_TireRubber",
        color=(0.036, 0.037, 0.040, 1.0),
        metallic=0.0,
        roughness=0.78,
    )
    mats["tire_compound"] = build_pbr_material(
        f"{prefix}_TireStripe",
        color=spec.tire_compound_color,
        metallic=0.0,
        roughness=0.52,
    )

    # Cockpit & glass
    mats["cockpit_alcantara"] = build_pbr_material(
        f"{prefix}_Alcantara",
        color=(0.045, 0.046, 0.052, 1.0),
        metallic=0.0,
        roughness=0.88,
    )
    mats["helmet"] = build_pbr_material(
        f"{prefix}_Helmet",
        color=spec.helmet_color,
        metallic=0.35,
        roughness=0.14,
        coat_weight=0.95,
        coat_roughness=0.04,
    )
    mats["glass_visor"] = build_pbr_material(
        f"{prefix}_GlassVisor",
        color=(0.03, 0.05, 0.08, 1.0),
        metallic=0.20,
        roughness=0.06,
        coat_weight=1.0,
        coat_roughness=0.02,
        alpha=0.62,
    )
    mats["lcd_screen"] = build_pbr_material(
        f"{prefix}_SteerLCD",
        color=(0.06, 0.14, 0.18, 1.0),
        metallic=0.1,
        roughness=0.15,
        emission=(0.12, 0.78, 0.96, 1.0),
        emission_strength=1.4,
    )

    # Emissive lighting
    mats["brake_light"] = build_pbr_material(
        f"{prefix}_BrakeLight",
        color=(0.85, 0.04, 0.04, 1.0),
        metallic=0.0,
        roughness=0.22,
        emission=(1.0, 0.04, 0.03, 1.0),
        emission_strength=2.2,
    )
    mats["rain_light"] = build_pbr_material(
        f"{prefix}_RainLight",
        color=(0.90, 0.05, 0.05, 1.0),
        metallic=0.0,
        roughness=0.18,
        emission=(1.0, 0.05, 0.03, 1.0),
        emission_strength=3.0,
    )
    mats["headlight"] = build_pbr_material(
        f"{prefix}_Headlight",
        color=(0.92, 0.96, 1.0, 1.0),
        metallic=0.1,
        roughness=0.12,
        emission=(0.92, 0.96, 1.0, 1.0),
        emission_strength=1.8,
    )
    mats["drs_flap"] = build_pbr_material(
        f"{prefix}_DRSFlap",
        color=spec.primary_color,
        metallic=spec.metallic_paint,
        roughness=spec.paint_roughness,
        coat_weight=0.08 if is_matte else 1.0,
        coat_roughness=0.35 if is_matte else 0.05,
    )

    # Dedicated T-cam material (Driver 1 Black vs Driver 2 Fluo-Yellow)
    tcam_choice = (getattr(spec, "extra", {}) or {}).get("t_cam_color", "black")
    tcam_rgba = (0.88, 0.98, 0.04, 1.0) if tcam_choice == "yellow" else (0.02, 0.022, 0.026, 1.0)
    mats["t_cam"] = build_pbr_material(
        f"{prefix}_TCam",
        color=tcam_rgba,
        metallic=0.05,
        roughness=0.28,
        coat_weight=0.45,
        coat_roughness=0.12,
    )

    # Modular damage materials (frayed carbon fracture edge + scuffed crack overlay)
    mats["damage_carbon"] = build_pbr_material(
        f"{prefix}_DamageCarbon",
        color=(0.028, 0.030, 0.034, 1.0),
        metallic=0.08,
        roughness=0.72,
    )
    mats["damage_scuff"] = build_pbr_material(
        f"{prefix}_DamageScuff",
        color=(0.06, 0.062, 0.068, 1.0),
        metallic=0.10,
        roughness=0.68,
        alpha=0.88,
    )

    return mats
