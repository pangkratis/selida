"""Render preview stills from the saved friend .blend files.

blender -b -P friends_render.py -- <friend> <out_dir> [--res 480] [--samples 48]
python friends_render.py lineup <out_dir>      (all five side by side, same scale)

Writes transparent PNGs (with a soft contact shadow): view-front, view-three-quarter, view-side,
view-back and one per pose in POSES. friends_sheet.py lays them out on white and dark.
"""
import json
import math
import os
import sys

import bpy  # noqa
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
CFG = json.load(open(os.path.join(HERE, 'friends.json')))
BLEND = os.path.join(HERE, 'blend')

VIEWS = {'front': 0, 'three-quarter': 32, 'side': 90, 'back': 180}
# pose name -> (eyes, mouth, list of (bone, op, args))
POSES = {
    'neutral': (0, 0, []),
    'happy': (1, 0, [('arm.L', 'rot', ('Y', -55)), ('arm.R', 'rot', ('Y', 55))]),
    'celebrate': (1, 1, [('arm.L', 'rot', ('Y', -125)), ('arm.R', 'rot', ('Y', 125)),
                         ('body', 'scale', (0.97, 1.06, 0.97))]),
    'sleepy': (2, 0, [('body', 'scale', (1.04, 0.93, 1.04)), ('upper', 'rot', ('Y', 9)),
                      ('arm.L', 'rot', ('Y', 8)), ('arm.R', 'rot', ('Y', -8))]),
    'surprised': (0, 2, [('eye.L', 'scale', (1.25, 1.25, 1.25)), ('eye.R', 'scale', (1.25, 1.25, 1.25)),
                         ('arm.L', 'rot', ('Y', -35)), ('arm.R', 'rot', ('Y', 35)),
                         ('body', 'scale', (0.98, 1.04, 0.98))]),
    'step': (0, 0, [('foot.L', 'move', (0, -0.02, 0.07)), ('foot.L', 'rot', ('X', -18)),
                    ('upper', 'rot', ('X', -6)), ('body', 'rot', ('Y', -4)),
                    ('arm.L', 'rot', ('X', 25)), ('arm.R', 'rot', ('X', -25))]),
}


def extent(name):
    F = CFG['friends'][name]
    b = F['body']
    h = b['bottom'] + b['size'][2]
    w = max(b['size'][0], 2 * (F['arms']['tip'][0] + F['arms']['r']))
    return w, h


def rot_world(rig, pb, axis, deg, scale_ref):
    bpy.context.view_layer.update()
    h = pb.head.copy()
    R = Matrix.Rotation(math.radians(deg), 4, axis)
    pb.matrix = Matrix.Translation(h) @ R @ Matrix.Translation(-h) @ pb.matrix


def set_pose(rig, eyes, mouth, ops, size):
    for pb in rig.pose.bones:
        pb.matrix_basis = Matrix()
    rig['eyes'] = eyes
    rig['mouth'] = mouth
    for bone, op, a in ops:
        pb = rig.pose.bones[bone]
        if op == 'rot':
            rot_world(rig, pb, a[0], a[1], size)
        elif op == 'scale':
            pb.scale = a
        elif op == 'move':
            bpy.context.view_layer.update()
            pb.matrix = Matrix.Translation(Vector(a) * size) @ pb.matrix
        bpy.context.view_layer.update()
    rig.update_tag()
    bpy.context.view_layer.update()


def setup_scene(res, samples, w, h, cx=0.0):
    sc = bpy.context.scene
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.render.film_transparent = True
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    # contact shadow
    me = bpy.data.meshes.new('ground')
    s = 20
    me.from_pydata([(-s, -s, 0), (s, -s, 0), (s, s, 0), (-s, s, 0)], [], [(0, 1, 2, 3)])
    g = bpy.data.objects.new('GROUND', me); sc.collection.objects.link(g)
    g.is_shadow_catcher = True
    # camera: 85mm, 8 degrees above, framed on the character
    cam = sc.camera
    aspect = res[0] / res[1]
    cam.data.sensor_fit = 'HORIZONTAL' if aspect >= 1 else 'VERTICAL'
    fov = 2 * math.atan(18 / cam.data.lens)  # along the fitted (longer) side
    long_side = max(w * 1.3, h * 1.3 * aspect) if aspect >= 1 else max(h * 1.3, w * 1.3 / aspect)
    dist = long_side / 2 / math.tan(fov / 2)
    el = math.radians(8)
    tgt = Vector((cx, 0, h * 0.48))
    cam.location = tgt + Vector((0, -math.cos(el) * dist, math.sin(el) * dist))
    cam.rotation_euler = (math.radians(90) - el, 0, 0)


def render(path):
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def friend(name, out, res, samples):
    bpy.ops.wm.open_mainfile(filepath=os.path.join(BLEND, f'friend-{name}.blend'))
    rig = bpy.data.objects[f'RIG_{name}']
    w, h = extent(name)
    setup_scene((res, res), samples, w, h)
    os.makedirs(out, exist_ok=True)
    size = h
    only = os.environ.get('ONLY', '').split(',') if os.environ.get('ONLY') else None
    for v, ang in VIEWS.items():
        if only and v not in only:
            continue
        set_pose(rig, 0, 0, [], size)
        rig.rotation_euler = (0, 0, math.radians(ang))
        render(os.path.join(out, f'{name}-view-{v}.png'))
    for p, (e, m, ops) in POSES.items():
        if only and p not in only:
            continue
        rig.rotation_euler = (0, 0, math.radians(14 if p == 'step' else 0))
        set_pose(rig, e, m, ops, size)
        render(os.path.join(out, f'{name}-pose-{p}.png'))


def lineup(out, res, samples, order=('tall', 'circle', 'square', 'blob', 'triangle')):
    bpy.ops.wm.open_mainfile(filepath=os.path.join(BLEND, 'friend-circle.blend'))
    sc = bpy.context.scene
    x = 0.0
    gap = 0.07
    maxh = 0
    for n in order:
        if n != 'circle':  # circle is the open file; append the others
            path = os.path.join(BLEND, f'friend-{n}.blend')
            with bpy.data.libraries.load(path) as (src, dst):
                dst.collections = [f'FRIEND_{n}']
            sc.collection.children.link(dst.collections[0])
        w, h = extent(n)
        maxh = max(maxh, h)
        rig = bpy.data.objects[f'RIG_{n}']
        rig.location.x = x + w / 2
        x += w + gap
    total = x - gap
    setup_scene(res, samples, total, maxh, cx=total / 2)
    render(os.path.join(out, 'lineup.png'))


if __name__ == '__main__':
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    res, samples = 480, 48
    if '--res' in argv:
        i = argv.index('--res'); res = int(argv[i + 1]); del argv[i:i + 2]
    if '--samples' in argv:
        i = argv.index('--samples'); samples = int(argv[i + 1]); del argv[i:i + 2]
    who, out = argv[0], argv[1]
    os.makedirs(out, exist_ok=True)
    if who == 'lineup':
        lineup(out, (res * 4, int(res * 1.5)), samples)
    else:
        friend(who, out, res, samples)
