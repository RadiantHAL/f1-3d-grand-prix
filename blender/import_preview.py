"""Import a circuit exported from the game and save it as a sorted .blend.

Usage: python import_preview.py <circuit.glb> <out.blend>   (needs bpy)
Run through scripts/export-preview.mjs rather than by hand.
"""
import sys
from pathlib import Path

import bpy

COLLECTIONS = ("Track_Surface", "Safety_Barriers", "Circuit_Environment",
               "Track_Decorations", "Racing_Infrastructure", "Pit_Complex")


def main(glb, out):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(glb))
    scene = bpy.context.scene
    targets = {}
    for name in COLLECTIONS:
        targets[name] = bpy.data.collections.new(name)
        scene.collection.children.link(targets[name])
    for obj in list(scene.objects):
        target = targets.get(obj.get("collection"), targets["Circuit_Environment"])
        for current in list(obj.users_collection):
            current.objects.unlink(obj)
        target.objects.link(obj)

    sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
    sun.data.energy = 3.0
    sun.rotation_euler = (0.7, 0.3, 0.4)
    targets["Circuit_Environment"].objects.link(sun)

    bpy.ops.wm.save_as_mainfile(filepath=str(Path(out).resolve()), compress=True)
    counts = ", ".join(f"{n} {len(c.objects)}" for n, c in targets.items())
    print(f"{Path(out).name}: {counts}")


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
