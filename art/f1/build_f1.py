import bpy, math
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
def mat(n,col,rough=0.35,metal=0.0,coat=0.0):
    m=bpy.data.materials.new(n); m.use_nodes=True; b=m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value=(*col,1); b.inputs["Roughness"].default_value=rough
    b.inputs["Metallic"].default_value=metal; b.inputs["Coat Weight"].default_value=coat; return m
red=mat("paint",(0.6,0.008,0.008),0.22,0.3,1); carbon=mat("carbon",(0.015,0.015,0.018),0.4,0.2)
rubber=mat("rubber",(0.008,0.008,0.008),0.85); white=mat("white",(0.8,0.8,0.8),0.3)
yellow=mat("yellow",(0.85,0.55,0),0.4); metal=mat("metal",(0.35,0.36,0.38),0.3,1)
def obj(n,V,F,m,smooth=True,bevel=0.0):
    me=bpy.data.meshes.new(n); me.from_pydata(V,[],F); me.update()
    o=bpy.data.objects.new(n,me); sc.collection.objects.link(o); me.materials.append(m)
    for p in me.polygons: p.use_smooth=smooth
    if bevel:
        d=o.modifiers.new("b",'BEVEL'); d.width=bevel; d.segments=3
    return o
def loft(n,st,m,seg=40,y=0.0):
    V=[]
    for x,w,z0,z1 in st:
        for i in range(seg):
            a=2*math.pi*i/seg; c,s=math.cos(a),math.sin(a)
            V.append((x,y+w*math.copysign(abs(c)**0.7,c),(z0+z1)/2+(z1-z0)/2*math.copysign(abs(s)**0.7,s)))
    F=[(k*seg+i,k*seg+(i+1)%seg,(k+1)*seg+(i+1)%seg,(k+1)*seg+i) for k in range(len(st)-1) for i in range(seg)]
    F+=[tuple(range(seg))[::-1],tuple(range((len(st)-1)*seg,len(st)*seg))]
    o=obj(n,V,F,m); s=o.modifiers.new("s",'SUBSURF'); s.levels=1; s.render_levels=2; return o
def box(n,c,d,m,rot=(0,0,0),bevel=0.012):
    x,y,z=(v/2 for v in d)
    V=[(i*x,j*y,k*z) for i in (-1,1) for j in (-1,1) for k in (-1,1)]
    F=[(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)]
    o=obj(n,V,F,m,False,bevel); o.location=c; o.rotation_euler=rot; return o
def tube(n,pts,r,m):
    cu=bpy.data.curves.new(n,'CURVE'); cu.dimensions='3D'; cu.bevel_depth=r; cu.bevel_resolution=4
    sp=cu.splines.new('BEZIER'); sp.bezier_points.add(len(pts)-1)
    for p,co in zip(sp.bezier_points,pts):
        p.co=co; p.handle_left_type=p.handle_right_type='AUTO'
    o=bpy.data.objects.new(n,cu); sc.collection.objects.link(o); cu.materials.append(m)
def cyl(x,y,z,r,w,m,bevel=0.0,seg=64):
    V=[(x+r*math.cos(2*math.pi*i/seg),y+dy,z+r*math.sin(2*math.pi*i/seg)) for dy in (-w/2,w/2) for i in range(seg)]
    F=[(i,i+seg,(i+1)%seg+seg,(i+1)%seg) for i in range(seg)]+[tuple(range(seg)),tuple(range(seg,2*seg))[::-1]]
    obj("wheel",V,F,m,False,bevel)
loft("tub",[(-0.9,0.36,0.14,0.62),(0.1,0.38,0.14,0.62),(0.9,0.3,0.16,0.56),(1.7,0.2,0.2,0.46),(2.45,0.11,0.18,0.32),(2.8,0.05,0.18,0.24)],red)
loft("cover",[(-2.15,0.05,0.34,0.46),(-1.5,0.13,0.24,0.62),(-0.8,0.26,0.22,0.86),(-0.3,0.2,0.3,1.02),(-0.05,0.13,0.7,1.02)],red)
for s in (-1,1):
    loft("pod",[(-1.55,0.08,0.16,0.3),(-0.9,0.22,0.17,0.48),(-0.1,0.28,0.25,0.57),(0.5,0.24,0.32,0.56)],red,y=s*0.56)
    box("inlet",(0.52,s*0.56,0.44),(0.05,0.38,0.15),carbon)
box("floor",(-0.35,0,0.1),(3.2,1.7,0.05),carbon)
box("diffuser",(-2.15,0,0.19),(0.6,1,0.03),carbon,(0,0.31,0))
for y in (-0.36,-0.12,0.12,0.36): box("strake",(-2.15,y,0.16),(0.55,0.02,0.15),carbon)
for i,(x,z,w) in enumerate([(2.82,0.1,1.95),(2.66,0.15,1.9),(2.52,0.21,1.84),(2.4,0.27,1.76)]):
    for s in (-1,1): box("fw",(x-0.04,s*w/4,z),(0.2,w/2,0.022),carbon if i<2 else red,(0,math.radians(8+i*7),s*0.12))
for s in (-1,1):
    box("fwend",(2.6,s*0.99,0.22),(0.55,0.035,0.26),red,bevel=0.05)
    box("pillar",(2.68,s*0.09,0.18),(0.16,0.025,0.14),carbon)
    box("rwend",(-2.36,s*0.56,0.78),(0.5,0.03,0.68),carbon,bevel=0.12)
box("rwmain",(-2.3,0,0.9),(0.42,1.08,0.04),carbon,(0,0.17,0))
box("drs",(-2.45,0,1.04),(0.26,1.08,0.025),red,(0,0.52,0))
box("beam",(-2.28,0,0.5),(0.2,0.95,0.025),carbon,(0,0.24,0))
tube("pylon",[(-2.05,0,0.35),(-2.18,0,0.7),(-2.34,0,0.94)],0.025,metal)
tube("halo",[(-0.12,-0.27,0.66),(0.36,-0.24,0.84),(0.66,0,0.87),(0.36,0.24,0.84),(-0.12,0.27,0.66)],0.033,carbon)
tube("post",[(0.66,0,0.87),(0.82,0,0.55)],0.03,carbon)
loft("helmet",[(0,0.05,0.62,0.7),(0.1,0.14,0.56,0.82),(0.26,0.13,0.57,0.8),(0.34,0.07,0.62,0.73)],white)
box("visor",(0.3,0,0.71),(0.08,0.2,0.055),carbon,bevel=0.025)
box("tcam",(-0.25,0,1.07),(0.14,0.34,0.045),yellow)
for s in (-1,1):
    box("mirror",(0.62,s*0.52,0.66),(0.09,0.18,0.085),red,bevel=0.03)
    tube("stay",[(0.62,s*0.3,0.56),(0.62,s*0.46,0.64)],0.012,carbon)
for x,w in ((1.7,0.36),(-1.65,0.44)):
    for s in (-1,1):
        y=s*0.82; cyl(x,y,0.36,0.36,w,rubber,0.07); face=y+s*(w/2+0.004)
        for r,m,k in ((0.3,yellow,0),(0.272,rubber,1),(0.235,carbon,2),(0.05,metal,3)): cyl(x,face+s*0.003*k,0.36,r,0.006,m)
        for z0,z1 in ((0.2,0.24),(0.46,0.42)):
            for dx in (-0.3,0.25): tube("arm",[(x+dx,s*0.2,z1),(x,s*(0.82-w/2),z0+0.04)],0.014,carbon)
box("ground",(0,0,-0.05),(60,60,0.1),mat("floor",(0.025,0.027,0.032),0.3))
wd=bpy.data.worlds.new("w"); sc.world=wd; wd.use_nodes=True
bg=wd.node_tree.nodes["Background"]; bg.inputs[0].default_value=(0.05,0.06,0.08,1)
def look(o,t=(0,0,0.4)): o.rotation_euler=(Vector(t)-o.location).to_track_quat('-Z','Y').to_euler()
for loc,p,size in (((3,-4,4),350,3),((-4,3,3),300,2),((1,4,2),150,4),((-3,-3,1.5),90,1)):
    L=bpy.data.lights.new("a",'AREA'); L.energy=p; L.size=size
    o=bpy.data.objects.new("a",L); sc.collection.objects.link(o); o.location=loc; look(o)
cam=bpy.data.cameras.new("c"); cam.lens=60
c=bpy.data.objects.new("c",cam); sc.collection.objects.link(c); c.location=(7.2,-5.8,2.8); look(c,(0.1,0,0.35)); sc.camera=c
sc.render.engine='CYCLES'; sc.cycles.samples=48; sc.cycles.use_denoising=True
sc.render.resolution_x,sc.render.resolution_y=1600,900
sc.render.filepath="//f1_render.png"
bpy.ops.wm.save_as_mainfile(filepath="//f1_car.blend")
bpy.ops.render.render(write_still=True)
