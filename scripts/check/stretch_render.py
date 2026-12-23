# 실행: blender --background --factory-startup --python scripts/check/stretch_render.py -- <내보낸 폴더> <출력 png>
# 위 두 줄은 피부, 아래 두 줄은 근육과 뼈. 줄마다 앞과 왼쪽 옆 모습.
import bpy, json, math, os, sys
import numpy as np
src, out = sys.argv[sys.argv.index('--') + 1:][:2]
info = json.load(open(f'{src}/index.json'))
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'BLENDER_WORKBENCH'
sh = sc.display.shading
sh.light, sh.color_type, sh.show_cavity = 'STUDIO', 'OBJECT', True
sc.display.render_aa = '8'
sc.view_settings.view_transform = 'Standard'
W = H = 480
sc.render.resolution_x, sc.render.resolution_y = W, H
sc.world = bpy.data.worlds.new('w'); sc.world.color = (0.9, 0.9, 0.88)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type, cam.data.ortho_scale = 'ORTHO', 0.58
tmp = os.path.join(src, 'shot.png')
sheet = np.ones((H * 4, W * len(info['poses']), 4), np.float32)
objs = {}
for col, pose in enumerate(info['poses']):
    for i, m in enumerate(info['meshes']):
        n = m['name']
        p = np.fromfile(f'{src}/{n}.{pose}.pos', np.float32).reshape(-1, 3)
        f = np.fromfile(f'{src}/{n}.idx', np.uint32).reshape(-1, 3)
        me = bpy.data.meshes.new(n)
        me.from_pydata(np.stack([p[:, 0], -p[:, 2], p[:, 1]], 1).tolist(), [], f.tolist())
        me.shade_smooth()
        if n in objs: objs[n].data = me
        else:
            o = objs[n] = bpy.data.objects.new(n, me); sc.collection.objects.link(o)
            h = (i * 0.37) % 1
            o.color = (0.85, 0.68, 0.58, 1) if n == 'skin' else (0.93, 0.9, 0.8, 1) if n.startswith('bones') else (0.55 + 0.35 * h, 0.2 + 0.25 * (1 - h), 0.2 + 0.2 * h, 1)
    for row, (layer, view) in enumerate([(a, b) for a in ('skin', 'inner') for b in ('front', 'side')]):
        for n, o in objs.items(): o.hide_render = (n == 'skin') != (layer == 'skin')
        a = 0 if view == 'front' else math.pi / 2
        cam.location = (2 * math.sin(a), -2 * math.cos(a), 0.02)
        cam.rotation_euler = (math.pi / 2, 0, a)
        sc.render.filepath = tmp; bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(tmp, check_existing=False)
        sheet[(3 - row) * H:(4 - row) * H, col * W:(col + 1) * W] = np.array(img.pixels[:], np.float32).reshape(H, W, 4)
        bpy.data.images.remove(img)
im = bpy.data.images.new('sheet', W * len(info['poses']), H * 4)
im.pixels = sheet.ravel().tolist(); im.filepath_raw = out; im.file_format = 'PNG'; im.save()
