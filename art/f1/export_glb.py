import bpy, math, sys
from mathutils import Vector
import os; src=open(os.path.join(os.path.dirname(__file__),'build_f1.py')).read(); src=src[:src.index('box("ground"')]
# match the game's wheel positions and keep the sidepods clear of the rear tyres
src=src.replace('(-1.65,0.44)','(-1.45,0.44)').replace('[(-1.55,0.08,0.16,0.3),(-0.9,0.22,0.17,0.48)','[(-1.15,0.04,0.18,0.3),(-0.65,0.2,0.18,0.48)')
src=src.replace("s.levels=1; s.render_levels=2","s.levels=1; s.render_levels=1").replace("d.segments=3","d.segments=1").replace("seg=64","seg=28").replace("seg=40","seg=24").replace("cu.bevel_resolution=4","cu.bevel_resolution=1; cu.resolution_u=6")
src=src.replace('box("drs",','drs=box("drs",').replace('box("drs=box','box("drs').replace('loft("helmet",','hel=loft("helmet",')
src=src.replace('def cyl(x,y,z,r,w,m,bevel=0.0,seg=28):','def cyl(x,y,z,r,w,m,bevel=0.0,seg=28):\n    n0=len(sc.collection.objects)').replace('    obj("wheel",V,F,m,False,bevel)','    o=obj("wheel",V,F,m,False,bevel); o["corner"]=("F" if x>0 else "R")+("L" if y>0 else "R")')
exec(src)
def named(n,col,r=0.35,me=0.0): return mat(n,col,r,me)
for m,n in ((red,"livery_primary"),(carbon,"carbon"),(yellow,"tirestripe"),(metal,"rim"),(white,"helmet_shell")): m.name=n
disc=named("brakedisc",(0.04,0.04,0.045),0.42,0.7); rain=named("rainlight",(0.5,0,0),0.3); tc=named("tcam",(0.85,0.55,0),0.4)
box("rain",(-2.42,0,0.34),(0.05,0.07,0.1),rain)
for o in sc.objects:
    if o.name.startswith("tcam"): o.data.materials[0]=tc
flap=named("drsflap",(0.6,0.01,0.01),0.25,0.35); drs.data.materials[0]=flap
for x,yy in ((1.65,0.82),(-1.45,0.82)):
    for s in (-1,1):
        cyl(x,s*(yy+(0.18 if x>0 else 0.22)+0.02),0.36,0.17,0.008,disc)
# apply modifiers and curves so everything is a plain mesh
bpy.ops.object.select_all(action='SELECT'); bpy.context.view_layer.objects.active=sc.objects[0]
bpy.ops.object.convert(target='MESH'); bpy.context.view_layer.update()
def empty(n,loc,parent=None):
    e=bpy.data.objects.new(n,None); sc.collection.objects.link(e); e.location=loc; bpy.context.view_layer.update()
    if parent: keep(e,parent)
    return e
def keep(o,p):
    w=o.matrix_world.copy(); o.parent=p; bpy.context.view_layer.update(); o.matrix_world=w
meshes=[o for o in sc.objects if o.type=='MESH']
body=empty("Body",(0,0,0))
pivot=empty("DRS_Flap",(-2.563,0,1.105)); pivot["openAngle"]=0.5
wheels={}
for c,(x,y) in {"FL":(1.65,-0.82),"FR":(1.65,0.82),"RL":(-1.45,-0.82),"RR":(-1.45,0.82)}.items():
    st=empty("Steer_"+c,(x,y,0.36)) if c[0]=="F" else None
    wheels[c]=empty("Wheel_"+c,(x,y,0.36),st)
empty("Exhaust_Anchor",(-2.2,0,0.4))
bpy.context.view_layer.update()
groups={}
for o in meshes:
    if o is drs: parent=pivot
    elif "corner" in o or o.data.materials[0]==disc:
        p=o.matrix_world @ (sum((v.co for v in o.data.vertices),Vector())/len(o.data.vertices))
        parent=wheels[("F" if p.x>0 else "R")+("L" if p.y<0 else "R")]
    else: parent=body
    keep(o,parent); groups.setdefault((parent.name,o.data.materials[0].name),[]).append(o)
for objs in groups.values():
    if len(objs)>1:
        bpy.ops.object.select_all(action='DESELECT')
        for o in objs: o.select_set(True)
        bpy.context.view_layer.objects.active=objs[0]; bpy.ops.object.join()
tris=sum(sum(len(p.vertices)-2 for p in o.data.polygons) for o in sc.objects if o.type=='MESH')
ratio=float(sys.argv[-1])
if ratio<1:
    for o in [o for o in sc.objects if o.type=='MESH']:
        d=o.modifiers.new("lod",'DECIMATE'); d.ratio=ratio
out=f"/tmp/custom_f1_lod{0 if ratio==1 else 1}.glb"
bpy.ops.export_scene.gltf(filepath=out,export_format='GLB',export_apply=True,export_extras=True,export_yup=True)
print("OUT",out,"tris",tris,"draws",sum(o.type=='MESH' for o in sc.objects))
