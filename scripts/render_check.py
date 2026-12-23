"""body.glb를 앞, 옆, 뒤에서 피부 있는 것과 없는 것으로 렌더해 docs/model-check.png 로 합친다."""
import bpy, os, math, sys
import numpy as np
from mathutils import Vector
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=f'{ROOT}/public/models/body.glb')
sc = bpy.context.scene; sc.render.engine = 'BLENDER_WORKBENCH'
sh = sc.display.shading; sh.light = 'STUDIO'; sh.color_type = 'OBJECT'; sh.show_cavity = True; sh.show_backface_culling = False
sc.world = bpy.data.worlds.new('w'); sh.background_type = 'WORLD'; sc.world.color = (.9, .9, .9)
sc.view_settings.view_transform = 'Standard'
P = [(.75,.25,.2),(.9,.55,.2),(.2,.5,.8),(.3,.7,.4),(.6,.3,.7),(.9,.8,.2),(.2,.7,.7),(.85,.4,.6),(.5,.6,.2),(.75,.4,.3),(.45,.4,.8)]
names = []
for o in bpy.data.objects:
    if o.type != 'MESH': continue
    b = o.name.rsplit('_', 1)[0]
    if o.name == 'skin': o.color = (.8,.62,.52,1)
    elif o.name.startswith('bones'): o.color = (.88,.85,.75,1)
    else:
        if b not in names: names.append(b)
        o.color = (*P[names.index(b)], 1)
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = 'ORTHO'
def shot(d, skin, c=(0, 0, -.02), size=.66, n=560):
    bpy.data.objects['skin'].hide_render = not skin
    d = Vector(d); cam.data.ortho_scale = size; cam.location = Vector(c) + d * 3
    cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
    sc.render.resolution_x = sc.render.resolution_y = n; sc.render.filepath = f'{ROOT}/data/work/shot.png'
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(sc.render.filepath); a = np.array(im.pixels[:]).reshape(n, n, 4); bpy.data.images.remove(im); return a
def sheet(rows, out):
    a = np.vstack([np.hstack(r) for r in rows[::-1]]); h, w = a.shape[:2]
    im = bpy.data.images.new('s', w, h); im.pixels = a.ravel(); im.filepath_raw = out; im.file_format = 'PNG'; im.save()
V = [(0,-1,0), (1,0,0), (0,1,0)]   # Blender에서 앞, 인체 왼쪽, 뒤
sheet([[shot(d, s) for d in V] for s in (True, False)], f'{ROOT}/docs/model-check.png')
sheet([[shot((0,-1,0), True, (0,-.1,.13), .26), shot((.7,-.7,0), True, (0,-.05,.13), .3), shot((1,0,0), True, (.07,0,.13), .2), shot((-1,0,0), True, (-.07,0,.13), .26)],
       [shot((0,-.5,-.86), True), shot((.5,.86,.1), False), shot((.6,-.8,.1), False), shot((-.6,-.8,.1), True, (0,0,.1), .4)]], f'{ROOT}/data/work/detail.png')
