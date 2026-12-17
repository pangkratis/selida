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

BLUE = mat('clay_blue', (44, 140, 232))
DARK = mat('eye', (22, 20, 22), rough=0.25, sss=0, coat=0.6)
PINK = mat('blush', (250, 168, 182), rough=0.7, sss=0.05)
ZMAT = mat('z', (120, 175, 240), rough=0.6)

def smooth(o):
    for p in o.data.polygons:
        p.use_smooth = True

# ---- rig root (everything moves with it) ----
root = bpy.data.objects.new('ROOT', None); sc.collection.objects.link(root)
body_pivot = bpy.data.objects.new('BODY_PIVOT', None); sc.collection.objects.link(body_pivot)
body_pivot.parent = root
body_pivot.location = (0, 0, 0.18)  # squash pivot at hips

# body: beveled cube
bpy.ops.mesh.primitive_cube_add(size=1)
body = bpy.context.object; body.name = 'BODY'
body.scale = (1.0, 0.82, 0.98)
bpy.ops.object.transform_apply(scale=True)
bv = body.modifiers.new('bevel', 'BEVEL'); bv.width = 0.15; bv.segments = 6; bv.limit_method = 'NONE'
sd = body.modifiers.new('sub', 'SUBSURF'); sd.levels = 2; sd.render_levels = 2
smooth(body); body.data.materials.append(BLUE)
body.parent = body_pivot; body.location = (0, 0, 0.49)

FRONT = -0.41  # body front face y
def ball(name, loc, scale, m, parent):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=1)
    o = bpy.context.object; o.name = name
    o.scale = scale; o.location = loc; smooth(o); o.data.materials.append(m)
    o.parent = parent
    return o

# face (children of body, coordinates in body space; body origin at its centre)
eyes = []
for s in (-1, 1):
    pv = bpy.data.objects.new(f'EYE_PIV_{s}', None); sc.collection.objects.link(pv)
    pv.parent = body; pv.location = (0.2 * s, FRONT - 0.005, 0.07)
    e = ball(f'EYE_{s}', (0, 0, 0), (0.042, 0.02, 0.05), DARK, pv)
    eyes.append(pv)
    ball(f'BLUSH_{s}', (0.27 * s, FRONT + 0.004, -0.035), (0.075, 0.012, 0.045), PINK, body)

# mouth: small arc curve
cu = bpy.data.curves.new('mouth', 'CURVE'); cu.dimensions = '3D'
sp = cu.splines.new('BEZIER'); sp.bezier_points.add(2)
pts = [(-0.07, 0, 0.0), (0, 0, -0.035), (0.07, 0, 0.0)]
for bp, p in zip(sp.bezier_points, pts):
    bp.co = p; bp.handle_left_type = bp.handle_right_type = 'AUTO'
cu.bevel_depth = 0.009; cu.bevel_resolution = 4
mouth = bpy.data.objects.new('MOUTH', cu); sc.collection.objects.link(mouth)
mouth.data.materials.append(DARK); mouth.parent = body
mouth.location = (0, FRONT - 0.012, -0.03)

# arms: nub capsules on pivots at shoulders
arms = []
for s in (-1, 1):
    pv = bpy.data.objects.new(f'ARM_PIV_{s}', None); sc.collection.objects.link(pv)
    pv.parent = body; pv.location = (0.5 * s, -0.02, -0.02)
    pv.rotation_mode = 'XYZ'
    ball(f'ARM_{s}', (0.06 * s, 0, -0.1), (0.075, 0.075, 0.13), BLUE, pv)
    arms.append(pv)

# feet (children of root so they stay planted while body squashes)
for s in (-1, 1):
    ball(f'FOOT_{s}', (0.2 * s, -0.04, 0.12), (0.105, 0.125, 0.12), BLUE, root)

# sleepy z
bpy.ops.object.text_add(location=(0.42, -0.2, 1.25))
zt = bpy.context.object; zt.name = 'Z'; zt.data.body = 'z'
zt.data.extrude = 0.02; zt.data.bevel_depth = 0.01; zt.data.size = 0.36
zt.data.align_x = 'CENTER'; zt.rotation_euler = (math.radians(90), 0, 0)
zt.data.materials.append(ZMAT); zt.parent = root
zt.hide_render = True

# ---- camera / light / render ----
cam_d = bpy.data.cameras.new('cam'); cam_d.type = 'ORTHO'; cam_d.ortho_scale = 1.9
cam = bpy.data.objects.new('CAM', cam_d); sc.collection.objects.link(cam)
cam.location = (0.35, -6, 1.48); cam.rotation_euler = (math.radians(88), 0, math.radians(3.3))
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
