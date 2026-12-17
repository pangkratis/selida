"""Procedural clay blue-square friend + two clips. Run: python square.py <clip> <outdir> [frames]"""
import sys, math, bpy
from mathutils import Vector

clip = sys.argv[1]
out = sys.argv[2]
only = sys.argv[3] if len(sys.argv) > 3 else None
RES = int(__import__('os').environ.get('RES', 240))

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

def srgb(c):
    return [((x / 255 + 0.055) / 1.055) ** 2.4 for x in c] + [1]

def mat(name, rgb, rough=0.55, sss=0.12, coat=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = srgb(rgb)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Subsurface Weight'].default_value = sss
    b.inputs['Subsurface Radius'].default_value = (0.3, 0.3, 0.3)
    b.inputs['Subsurface Scale'].default_value = 0.05
    b.inputs['Coat Weight'].default_value = coat
    b.inputs['Coat Roughness'].default_value = 0.15
    b.inputs['Sheen Weight'].default_value = 0.15
    return m

FRIEND = __import__('os').environ.get('FRIEND', 'square')
SPEC = {
    'square':   dict(color=(44, 140, 232), eye=1.0, eyes=(0.2, 0.07), blush=(0.27, -0.035), mouth=-0.03, arms=(0.5, -0.02), feet=0.2, foot=1.0),
    'circle':   dict(color=(250, 190, 30), eye=1.0, eyes=(0.17, 0.11), blush=(0.25, 0.01), mouth=0.04, arms=(0.47, -0.08), feet=0.17, foot=1.0),
    'triangle': dict(color=(242, 70, 98), eye=0.9, eyes=(0.13, -0.1), blush=(0.2, -0.18), mouth=-0.16, arms=(0.4, -0.22), feet=0.18, foot=0.9),
    'tall':     dict(color=(52, 186, 72), eye=0.72, eyes=(0.075, 0.4), blush=(0.115, 0.35), mouth=0.365, arms=(0.14, 0.05), feet=0.085, foot=0.7),
    'blob':     dict(color=(192, 122, 216), eye=1.0, eyes=(0.15, 0.13), blush=(0.23, 0.06), mouth=0.08, arms=(0.42, -0.12), feet=0.17, foot=1.0),
}[FRIEND]
BLUE = mat('clay', SPEC['color'])
DARK = mat('eye', (22, 20, 22), rough=0.25, sss=0, coat=0.6)
PINK = mat('blush', (250, 168, 182), rough=0.7, sss=0.05)
ZMAT = mat('z', (120, 175, 240), rough=0.6)

def smooth(o):
    for p in o.data.polygons:
        p.use_smooth = True

root = bpy.data.objects.new('ROOT', None); sc.collection.objects.link(root)
body_pivot = bpy.data.objects.new('BODY_PIVOT', None); sc.collection.objects.link(body_pivot)
body_pivot.parent = root
body_pivot.location = (0, 0, 0.18)

import bmesh
def make_body():
    if FRIEND in ('square', 'tall'):
        bpy.ops.mesh.primitive_cube_add(size=1)
        o = bpy.context.object
        o.scale = (1.0, 0.82, 0.98) if FRIEND == 'square' else (0.36, 0.33, 1.25)
        bpy.ops.object.transform_apply(scale=True)
        bv = o.modifiers.new('bevel', 'BEVEL'); bv.width = 0.15 if FRIEND == 'square' else 0.165; bv.segments = 6; bv.limit_method = 'NONE'
        h = 0.98 if FRIEND == 'square' else 1.25
    elif FRIEND == 'triangle':
        me = bpy.data.meshes.new('tri'); bm = bmesh.new()
        pts = [(-0.52, -0.52), (0.52, -0.52), (0, 0.6)]
        front = [bm.verts.new((x, -0.3, z)) for x, z in pts]
        back = [bm.verts.new((x, 0.3, z)) for x, z in pts]
        bm.faces.new(front[::-1]); bm.faces.new(back)
        for i in range(3):
            j = (i + 1) % 3
            bm.faces.new((front[i], front[j], back[j], back[i]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me); bm.free()
        o = bpy.data.objects.new('BODY', me); sc.collection.objects.link(o)
        bv = o.modifiers.new('bevel', 'BEVEL'); bv.width = 0.16; bv.segments = 6; bv.limit_method = 'NONE'
        h = 1.12
    else:  # circle, blob: deformed spheres
        bpy.ops.mesh.primitive_uv_sphere_add(segments=64, ring_count=32, radius=0.5)
        o = bpy.context.object
        for v in o.data.vertices:
            x, y, z = v.co
            if FRIEND == 'circle':
                v.co = (x * 1.0, y * 0.9, z * 0.97)
            else:
                zn = z / 0.5
                x *= 0.86 * (1 + 0.14 * max(0.0, -zn)); y *= 0.74
                x += 0.13 * max(0.0, zn) ** 2   # head leans right
                z = z * 1.02 + 0.09 * max(0.0, zn) * (x / 0.43)  # higher shoulder on the right
                v.co = (x, y, z)
        h = 0.97 if FRIEND == 'circle' else 1.0
    o.name = 'BODY'
    sd = o.modifiers.new('sub', 'SUBSURF'); sd.levels = 2; sd.render_levels = 2
    smooth(o); o.data.materials.append(BLUE)
    o.parent = body_pivot; o.location = (0, 0, h / 2 if FRIEND != 'triangle' else 0.52)
    return o, h

body, BODY_H = make_body()
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
eb = body.evaluated_get(dg)
from mathutils import Vector
def surf(x, z, out=0.0):
    ok, loc, nrm, _ = eb.ray_cast(Vector((x, -5, z)), Vector((0, 1, 0)))
    if not ok:
        return Vector((x, -0.4, z)), Vector((0, 0, 0))
    rot = Vector((0, -1, 0)).rotation_difference(nrm).to_euler()
    return loc + nrm * out, rot

def ball(name, loc, scale, m, parent, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=1)
    o = bpy.context.object; o.name = name
    o.scale = scale; o.location = loc; o.rotation_euler = rot; smooth(o); o.data.materials.append(m)
    o.parent = parent
    return o

E = SPEC['eye']
eyes = []
for s in (-1, 1):
    loc, rot = surf(SPEC['eyes'][0] * s, SPEC['eyes'][1], 0.004)
    pv = bpy.data.objects.new(f'EYE_PIV_{s}', None); sc.collection.objects.link(pv)
    pv.parent = body; pv.location = loc; pv.rotation_euler = rot
    ball(f'EYE_{s}', (0, 0, 0), (0.042 * E, 0.02 * E, 0.05 * E), DARK, pv)
    eyes.append(pv)
    loc, rot = surf(SPEC['blush'][0] * s, SPEC['blush'][1], -0.002)
    ball(f'BLUSH_{s}', loc, (0.075 * E, 0.012, 0.045 * E), PINK, body, rot)

cu = bpy.data.curves.new('mouth', 'CURVE'); cu.dimensions = '3D'
sp = cu.splines.new('BEZIER'); sp.bezier_points.add(2)
mw = 0.07 * E
loc, rot = surf(0, SPEC['mouth'], 0.0)
ends = [surf(-mw, SPEC['mouth'])[0], surf(mw, SPEC['mouth'])[0]]
pts = [(-mw, ends[0].y - loc.y - 0.004, 0.0), (0, -0.006, -0.035 * E), (mw, ends[1].y - loc.y - 0.004, 0.0)]
for bp, p in zip(sp.bezier_points, pts):
    bp.co = p; bp.handle_left_type = bp.handle_right_type = 'AUTO'
cu.bevel_depth = 0.009 * max(E, 0.85); cu.bevel_resolution = 4
mouth = bpy.data.objects.new('MOUTH', cu); sc.collection.objects.link(mouth)
mouth.data.materials.append(DARK); mouth.parent = body
mouth.location = loc + Vector((0, -0.008, 0))

arms = []
ax, az = SPEC['arms']
for s in (-1, 1):
    pv = bpy.data.objects.new(f'ARM_PIV_{s}', None); sc.collection.objects.link(pv)
    pv.parent = body; pv.location = (ax * s, -0.02, az)
    pv.rotation_mode = 'XYZ'
    ball(f'ARM_{s}', (0.06 * s, 0, -0.1), (0.075 * E, 0.075 * E, 0.13 * E), BLUE, pv)
    arms.append(pv)

F = SPEC['foot']
for s in (-1, 1):
    ball(f'FOOT_{s}', (SPEC['feet'] * s, -0.04, 0.12), (0.105 * F, 0.125 * F, 0.12), BLUE, root)

bpy.ops.object.text_add(location=(0.42, -0.2, 1.25))
zt = bpy.context.object; zt.name = 'Z'; zt.data.body = 'z'
zt.data.extrude = 0.02; zt.data.bevel_depth = 0.01; zt.data.size = 0.36
zt.data.align_x = 'CENTER'; zt.rotation_euler = (math.radians(90), 0, 0)
zt.data.materials.append(ZMAT); zt.parent = root
zt.hide_render = True

# ---- camera / light / render ----
cam_d = bpy.data.cameras.new('cam'); cam_d.type = 'ORTHO'; cam_d.ortho_scale = 1.9
cam = bpy.data.objects.new('CAM', cam_d); sc.collection.objects.link(cam)
STAND = clip in ('point', 'stand')
cam.location = (0.35, -6, 0.93 if STAND else 1.48); cam.rotation_euler = (math.radians(88), 0, math.radians(3.3))
sc.camera = cam

def light(name, kind, loc, energy, size, rot):
    d = bpy.data.lights.new(name, kind); d.energy = energy
    if kind == 'AREA': d.size = size
    o = bpy.data.objects.new(name, d); sc.collection.objects.link(o)
    o.location = loc; o.rotation_euler = [math.radians(a) for a in rot]
    return o
light('KEY', 'AREA', (-2.5, -3, 4), 420, 3.5, (40, 0, -35))
light('FILL', 'AREA', (3, -3, 1.5), 140, 4, (70, 0, 45))
light('RIM', 'AREA', (0, 3, 3), 160, 3, (-45, 0, 180))
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs[0].default_value = (0.92, 0.95, 1.0, 1)
w.node_tree.nodes['Background'].inputs[1].default_value = 0.55

sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'
sc.cycles.samples = int(__import__('os').environ.get('SAMPLES', 24)); sc.cycles.use_denoising = True
sc.render.film_transparent = True
sc.render.resolution_x = RES; sc.render.resolution_y = RES
sc.view_settings.view_transform = 'Standard'
sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'
sc.render.fps = 24

# ---- animation helpers ----
def key(o, path, frame, val, interp='BEZIER'):
    setattr(o, path, val) if not isinstance(val, tuple) else setattr(o, path, val)
    o.keyframe_insert(data_path=path, frame=frame)

def seq(o, path, pairs):
    for f, v in pairs:
        key(o, path, f, v)

def blink(f):
    for pv in eyes:
        seq(pv, 'scale', [(f, (1, 1, 1)), (f + 2, (1, 1, 0.12)), (f + 4, (1, 1, 1))])

ARM_REST = 0.0
if clip == 'peek':
    # 60 frames: rise from below the card edge, wave, blink, settle
    sc.frame_start, sc.frame_end = 1, 60
    seq(root, 'location', [(1, (0, 0, -1.15)), (6, (0, 0, -1.15)), (13, (0, 0, 0.12)), (17, (0, 0, -0.04)), (21, (0, 0, 0))])
    seq(body_pivot, 'scale', [(1, (1, 1, 1)), (10, (0.9, 0.9, 1.14)), (14, (1.08, 1.08, 0.88)), (18, (0.97, 0.97, 1.03)), (22, (1, 1, 1))])
    seq(body_pivot, 'rotation_euler', [(20, (0, 0, 0)), (26, (0, math.radians(-7), 0)), (48, (0, math.radians(-7), 0)), (54, (0, 0, 0))])
    r = arms[1]  # screen-left? s=+1 is +x = screen right
    wav = [(22, (0, 0, 0)), (27, (0, math.radians(-150), 0))]
    f = 27
    for i in range(3):
        wav += [(f + 4, (0, math.radians(-120), 0)), (f + 8, (0, math.radians(-155), 0))]
        f += 8
    wav += [(f + 6, (0, 0, 0))]
    seq(r, 'rotation_euler', wav)
    seq(arms[0], 'rotation_euler', [(22, (0, 0, 0)), (28, (0, math.radians(18), 0)), (50, (0, math.radians(18), 0)), (56, (0, 0, 0))])
    blink(52)
elif clip == 'sleep':
    # 72 frames: drowsy, sleeps with z, startled awake, silly hop + wiggle, settle
    sc.frame_start, sc.frame_end = 1, 72
    E = eyes
    for pv in E:
        seq(pv, 'scale', [(1, (1, 1, 1)), (6, (1, 1, 0.5)), (9, (1, 1, 0.9)), (14, (1, 1, 0.35)), (18, (1.15, 1, 0.1)),
                          (44, (1.15, 1, 0.1)), (46, (1.25, 1, 1.35)), (52, (1, 1, 1))])
    seq(body_pivot, 'rotation_euler', [(1, (0, 0, 0)), (18, (math.radians(4), math.radians(9), 0)),
                                       (30, (math.radians(4), math.radians(7), 0)), (42, (math.radians(4), math.radians(9), 0)),
                                       (46, (0, 0, 0)), (55, (0, math.radians(-10), 0)), (59, (0, math.radians(10), 0)),
                                       (63, (0, math.radians(-5), 0)), (68, (0, 0, 0))])
    seq(body_pivot, 'scale', [(1, (1, 1, 1)), (18, (1.03, 1.03, 0.95)), (24, (1.01, 1.01, 0.98)), (30, (1.04, 1.04, 0.94)),
                              (36, (1.01, 1.01, 0.98)), (42, (1.04, 1.04, 0.94)), (45, (1.1, 1.1, 0.85)),
                              (48, (0.9, 0.9, 1.15)), (53, (1.1, 1.1, 0.88)), (57, (1, 1, 1))])
    seq(root, 'location', [(45, (0, 0, 0)), (49, (0, 0, 0.32)), (53, (0, 0, 0)), (72, (0, 0, 0))])
    for i, a in enumerate(arms):
        s = 1 if i == 1 else -1
        seq(a, 'rotation_euler', [(1, (0, 0, 0)), (18, (0, math.radians(-12 * s), 0)), (45, (0, math.radians(-12 * s), 0)),
                                  (48, (0, math.radians(-140 * s), 0)), (56, (0, math.radians(-100 * s), 0)), (64, (0, 0, 0))])
    # the z floats up while asleep
    zt.hide_render = False
    seq(zt, 'location', [(1, (0.42, -0.2, 1.05)), (20, (0.42, -0.2, 1.05)), (42, (0.62, -0.2, 1.45))])
    seq(zt, 'scale', [(1, (0, 0, 0)), (20, (0, 0, 0)), (26, (1, 1, 1)), (40, (1.1, 1.1, 1.1)), (44, (0, 0, 0))])
    blink(64)
elif clip == 'point':
    # 56 frames, points toward screen-right (mirror in the app for left):
    # 0-19 look + reach, 20-35 two little "this one!" taps (loopable), 36-55 back to rest.
    sc.frame_start, sc.frame_end = 1, 56
    R = arms[1]
    for pv in eyes:
        seq(pv, 'delta_location', [(4, (0, 0, 0)), (9, (0.03, 0, -0.012)), (46, (0.03, 0, -0.012)), (52, (0, 0, 0))])
    seq(body_pivot, 'scale', [(1, (1, 1, 1)), (8, (1.06, 1.06, 0.92)), (13, (0.97, 0.97, 1.04)), (18, (1, 1, 1))])
    seq(body_pivot, 'rotation_euler', [(6, (0, 0, 0)), (14, (0, math.radians(9), 0)), (21, (0, math.radians(7), 0)),
                                       (24, (0, math.radians(9), 0)), (28, (0, math.radians(7), 0)), (32, (0, math.radians(9), 0)),
                                       (36, (0, math.radians(7), 0)), (44, (0, math.radians(7), 0)), (52, (0, 0, 0))])
    seq(R, 'rotation_euler', [(6, (0, 0, 0)), (15, (0, math.radians(-78), 0)), (21, (0, math.radians(-68), 0)),
                              (24, (0, math.radians(-80), 0)), (28, (0, math.radians(-68), 0)), (32, (0, math.radians(-80), 0)),
                              (36, (0, math.radians(-70), 0)), (44, (0, math.radians(-70), 0)), (52, (0, 0, 0))])
    seq(R, 'scale', [(6, (1, 1, 1)), (15, (1, 1, 1.3)), (44, (1, 1, 1.3)), (52, (1, 1, 1))])
    seq(arms[0], 'rotation_euler', [(6, (0, 0, 0)), (15, (0, math.radians(14), 0)), (44, (0, math.radians(14), 0)), (52, (0, 0, 0))])
    blink(40)
else:
    sc.frame_start = sc.frame_end = 1

frames = range(sc.frame_start, sc.frame_end + 1)
if only:
    frames = [int(x) for x in only.split(',')]
import os
os.makedirs(out, exist_ok=True)
for f in frames:
    sc.frame_set(f)
    sc.render.filepath = os.path.join(out, f'f{f:03d}.png')
    bpy.ops.render.render(write_still=True)
