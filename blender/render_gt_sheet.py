"""Render the labelled 11-car GT3 sheet: python render_gt_sheet.py out.png (needs bpy and Pillow)."""
import math, os, sys, tempfile, time
import bpy, mathutils
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public/models/vehicles/gt")
CARS = [("ferrari_296_gt3", "#51 Ferrari 296 GT3", "AF Corse"), ("mclaren_720s_gt3", "#59 McLaren 720S GT3 Evo", "Garage 59"),
        ("porsche_911_gt3r", "#911 Porsche 911 GT3 R", "Manthey EMA"), ("mercedes_amg_gt3", "#4 Mercedes-AMG GT3 Evo", "Mercedes-AMG Team HRT"),
        ("bmw_m4_gt3", "#31 BMW M4 GT3", "Team WRT"), ("aston_martin_vantage_gt3", "#23 Aston Martin Vantage GT3", "Heart of Racing Team"),
        ("lamborghini_huracan_gt3", "#63 Lamborghini Huracán GT3", "Iron Lynx"), ("audi_r8_lms_gt3", "#25 Audi R8 LMS GT3", "Saintéloc Racing"),
        ("ford_mustang_gt3", "#77 Ford Mustang GT3", "Proton Competition"), ("acura_nsx_gt3", "#66 Acura NSX GT3", "Gradient Racing"),
        ("lexus_rcf_gt3", "#14 Lexus RC F GT3", "Vasser Sullivan")]
W, H, LABEL, COLS = 1365, 904, 120, 3
if os.environ.get("CLASS") == "endurance":
    import json
    specs = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "specs/endurance.json")))["vehicles"]
    CARS = [(v["id"], f"#{v['number']} {v['display_name']}", v["team_label"]) for v in specs]
    ROOT = ROOT.replace("vehicles/gt", "vehicles/endurance")
    W, H, LABEL, COLS = 1024, 640, 100, 4
tmp = os.environ.get("TILES") or tempfile.mkdtemp()  # set TILES to resume a long render
os.makedirs(tmp, exist_ok=True)
STOP = time.time() + float(os.environ.get("BUDGET", 1e9))
tiles = []
for car, title, team in CARS:
    if os.path.exists(f"{tmp}/{car}.png"):
        tiles.append((Image.open(f"{tmp}/{car}.png").convert("RGBA"), title, team))
        continue
    if time.time() > STOP:
        sys.exit("time budget used; run again")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=f"{ROOT}/{car}_lod0.glb")
    sc = bpy.context.scene
    cam = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
    sc.collection.objects.link(cam)
    sc.camera, cam.data.lens, cam.location = cam, 66, (8, -6.5, 3.4)
    cam.rotation_euler = (mathutils.Vector((0, 0, .45)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    sun = bpy.data.objects.new("s", bpy.data.lights.new("s", "SUN"))
    sun.data.energy, sun.rotation_euler = 3, (.6, .3, .3)
    sc.collection.objects.link(sun)
    sc.world = bpy.data.worlds.new("w")
    sc.world.use_nodes = True
    nt = sc.world.node_tree
    coord, split, ramp = (nt.nodes.new(k) for k in ("ShaderNodeTexCoord", "ShaderNodeSeparateXYZ", "ShaderNodeValToRGB"))
    nt.links.new(coord.outputs["Generated"], split.inputs[0])
    nt.links.new(split.outputs["Z"], ramp.inputs[0])
    stops = ramp.color_ramp.elements
    stops[0].position, stops[0].color = 0, (.12, .13, .15, 1)
    stops[1].position, stops[1].color = .12, (.3, .32, .36, 1)
    stops.new(.55).color = (.22, .25, .3, 1)
    stops.new(.9).color = (.5, .52, .56, 1)
    nt.links.new(ramp.outputs[0], nt.nodes["Background"].inputs[0])
    for pos, power in (((-1, 5, 6), 60), ((5, 3, 2), 40)):
        rim = bpy.data.objects.new("r", bpy.data.lights.new("r", "AREA"))
        rim.data.energy, rim.data.size, rim.location = power, 3, pos
        rim.rotation_euler = (-mathutils.Vector(pos)).to_track_quat("-Z", "Y").to_euler()
        sc.collection.objects.link(rim)
    sc.render.engine, sc.cycles.samples, sc.render.film_transparent = "CYCLES", 16, True
    sc.render.resolution_x, sc.render.resolution_y = W, H
    sc.render.filepath = f"{tmp}/{car}.png"
    bpy.ops.render.render(write_still=True)
    tiles.append((Image.open(sc.render.filepath).convert("RGBA"), title, team))

GREY = (150, 154, 160)
sheet = Image.new("RGB", (4096, 4096 if COLS == 3 else (H + LABEL) * 3 + 60), GREY)  # one background, including the empty cell
draw = ImageDraw.Draw(sheet)
def font(size):
    try:
        return ImageFont.truetype("DejaVuSans-Bold.ttf", size)
    except OSError:
        return ImageFont.load_default(size)
for n, (img, title, team) in enumerate(tiles):
    x, y = n % COLS * W, n // COLS * (H + LABEL)
    sheet.paste(img, (x, y), img)
    draw.text((x + W / 2, y + H + 6), title, font=font(44), fill=(12, 14, 18), anchor="ma")
    draw.text((x + W / 2, y + H + 66), team, font=font(32), fill=(35, 38, 45), anchor="ma")
sheet.save(sys.argv[1])
