"""Render a clip of one friend from its saved .blend, frame by frame (no props).

python friends_clip.py <friend> <clip> <out_dir> [--res 240] [--samples 24]
(or: blender -b -P friends_clip.py -- <friend> <clip> <out_dir>)

Each frame's pose is computed from the frame number (CLIPS below) and rendered straight to
<out_dir>/f001.png ... with a transparent background, using the friend's LOOKDEV lights and
an orthographic camera that stays put, so the frames line up for a sprite sheet. Pack them
with pack_clip.py.

Clips (frame numbers match the segments in constants/mascot-manifest.ts)
- peek (60 f, bottom cut): rises from below a card edge (0-20), waves (21-59), blinks, settles.
- sleep (72 f, bottom cut): dozes off (0-19), snores with a floating z (20-42, loopable),
  startled awake with a hop and wiggle (43-71).
- point (56 f, full body, points screen-right): reach (0-19), two taps (20-35), back (36-55).
- stroll (120 f): walks in facing left (0-23, a 12-frame step cycle x2), turns to the front,
  looks around (left, right, a blink), stretches with a big yawn, smiles, turns right and
  walks out (108-119, one loopable step cycle). The app slides the sprite in and out.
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


def smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def ramp(f, a, b):
    """0 before frame a, 1 after frame b, eased between."""
    return smooth((f - a) / max(1, b - a))


def window(f, a, b, c, d):
    """Rises a→b, holds, falls c→d."""
    return ramp(f, a, b) * (1 - ramp(f, c, d))


def step_cycle(f, period=12):
    """Ops for an in-place walk: feet lift in turn, body bobs, arms swing."""
    ph = (f % period) / period * 2 * math.pi
    s = math.sin(ph)
    lift_l = max(0.0, s)
    lift_r = max(0.0, -s)
    bob = abs(math.sin(ph))
    return [
        ('foot.L', 'move', (0, -0.03 * lift_l, 0.07 * lift_l)), ('foot.L', 'rot', ('X', -16 * lift_l)),
        ('foot.R', 'move', (0, -0.03 * lift_r, 0.07 * lift_r)), ('foot.R', 'rot', ('X', -16 * lift_r)),
        ('body', 'scale', (1 + 0.025 * (1 - bob), 1 - 0.035 * (1 - bob), 1 + 0.025 * (1 - bob))),
        ('body', 'rot', ('Y', 3 * s)),
        ('arm.L', 'rot', ('X', 22 * s)), ('arm.R', 'rot', ('X', -22 * s)),
    ], 0.02 * bob


def stroll(f):
    """Pose for frame f (0-based): (yaw degrees, lift, eyes, mouth, ops)."""
    ops = []
    eyes, mouth = 0, 0
    lift = 0.0
    if f <= 23:  # walk in, facing left
        yaw = -32
        cyc, lift = step_cycle(f)
        ops += cyc
    elif f <= 31:  # turn to the front
        yaw = -32 * (1 - ramp(f, 24, 31))
    elif f <= 101:
        yaw = 0
        # look left, then right (the upper body turns, the head tilts a little)
        look = 14 * window(f, 32, 38, 46, 52) - 14 * window(f, 50, 56, 64, 70)
        ops += [('upper', 'rot', ('Z', look)), ('upper', 'rot', ('Y', -look * 0.35))]
        if 58 <= f <= 61:  # blink
            eyes = 2
        # stretch and yawn: arms up, body tall, eyes shut, mouth "o"
        st = window(f, 72, 80, 88, 95)
        ops += [('arm.L', 'rot', ('Y', -120 * st)), ('arm.R', 'rot', ('Y', 120 * st)),
                ('body', 'scale', (1 - 0.04 * st, 1 + 0.07 * st, 1 - 0.04 * st))]
        if 75 <= f <= 92:
            eyes, mouth = 2, 2
        # settle: squash a touch and smile with happy eyes
        sq = window(f, 94, 96, 97, 101)
        ops += [('body', 'scale', (1 + 0.04 * sq, 1 - 0.05 * sq, 1 + 0.04 * sq))]
        if 93 <= f <= 101:
            eyes = 1
    elif f <= 107:  # turn right
        yaw = 32 * ramp(f, 102, 107)
        eyes = 1 if f <= 104 else 0
    else:  # walk out, facing right (loopable 108-119)
        yaw = 32
        cyc, lift = step_cycle(f - 108)
        ops += cyc
    return yaw, lift, eyes, mouth, ops


def keys(f, pairs):
    """Value at 0-based frame f from (1-based frame, value) keys, eased between keys."""
    f1 = f + 1
    if f1 <= pairs[0][0]:
        return pairs[0][1]
    for (a, va), (b, vb) in zip(pairs, pairs[1:]):
        if f1 <= b:
            t = smooth((f1 - a) / max(1, b - a))
            if isinstance(va, tuple):
                return tuple(x + (y - x) * t for x, y in zip(va, vb))
            return va + (vb - va) * t
    return pairs[-1][1]


def blink_ops(f, at):
    """A quick blink starting at 1-based frame `at`."""
    sy = keys(f, [(at, 1.0), (at + 2, 0.12), (at + 4, 1.0)])
    return [('eye.L', 'scale', (1, sy, 1)), ('eye.R', 'scale', (1, sy, 1))]


def peek(f):
    lift = keys(f, [(1, -0.75), (6, -0.75), (13, 0.08), (17, -0.03), (21, 0.0)])
    sq = keys(f, [(1, (1, 1)), (10, (0.9, 1.14)), (14, (1.08, 0.88)), (18, (0.97, 1.03)), (22, (1, 1))])
    tilt = keys(f, [(20, 0), (26, -7), (48, -7), (54, 0)])
    wav = [(22, 0), (27, -150)]
    k = 27
    for _ in range(3):
        wav += [(k + 4, -120), (k + 8, -155)]
        k += 8
    wav += [(k + 6, 0)]
    other = keys(f, [(22, 0), (28, 18), (50, 18), (56, 0)])
    ops = [('body', 'scale', (sq[0], sq[1], sq[0])), ('body', 'rot', ('Y', tilt)),
           ('arm.L', 'rot', ('Y', keys(f, wav))), ('arm.R', 'rot', ('Y', other))] + blink_ops(f, 52)
    return 0, lift, 0, 0, ops


def sleep(f):
    ey = keys(f, [(1, (1, 1, 1)), (6, (1, 0.5, 1)), (9, (1, 0.9, 1)), (14, (1, 0.35, 1)), (18, (1.15, 0.1, 1)),
                  (44, (1.15, 0.1, 1)), (46, (1.25, 1.35, 1.25)), (52, (1, 1, 1))])
    lean = keys(f, [(1, (0, 0)), (18, (4, 9)), (30, (4, 7)), (42, (4, 9)), (46, (0, 0)), (55, (0, -10)),
                    (59, (0, 10)), (63, (0, -5)), (68, (0, 0))])
    sq = keys(f, [(1, (1, 1)), (18, (1.03, 0.95)), (24, (1.01, 0.98)), (30, (1.04, 0.94)), (36, (1.01, 0.98)),
                  (42, (1.04, 0.94)), (45, (1.1, 0.85)), (48, (0.9, 1.15)), (53, (1.1, 0.88)), (57, (1, 1))])
    hop = keys(f, [(45, 0.0), (49, 0.22), (53, 0.0)])
    arm = keys(f, [(1, 0), (18, -12), (45, -12), (48, -140), (56, -100), (64, 0)])
    ops = [('body', 'scale', (sq[0], sq[1], sq[0])), ('body', 'rot', ('X', lean[0])), ('body', 'rot', ('Y', lean[1])),
           ('eye.L', 'scale', ey), ('eye.R', 'scale', ey),
           ('arm.L', 'rot', ('Y', arm)), ('arm.R', 'rot', ('Y', -arm))] + blink_ops(f, 64)
    # eyes 2 (closed lines) while asleep reads better on the new face than squashed dots
    eyes = 2 if 17 <= f + 1 <= 44 else 0
    z = {
        'loc': keys(f, [(1, (0.34, 0.95)), (20, (0.34, 0.95)), (42, (0.5, 1.25))]),
        'scale': keys(f, [(1, 0.0), (20, 0.0), (26, 1.0), (40, 1.1), (44, 0.0)]),
    }
    return 0, hop, eyes, 0, ops, z


def point(f):
    look = keys(f, [(4, 0.0), (9, 12.0), (46, 12.0), (52, 0.0)])
    sq = keys(f, [(1, (1, 1)), (8, (1.06, 0.92)), (13, (0.97, 1.04)), (18, (1, 1))])
    tilt = keys(f, [(6, 0), (14, 9), (21, 7), (24, 9), (28, 7), (32, 9), (36, 7), (44, 7), (52, 0)])
    reach = keys(f, [(6, 0), (15, -78), (21, -68), (24, -80), (28, -68), (32, -80), (36, -70), (44, -70), (52, 0)])
    longer = keys(f, [(6, 1.0), (15, 1.3), (44, 1.3), (52, 1.0)])
    other = keys(f, [(6, 0), (15, 14), (44, 14), (52, 0)])
    ops = [('body', 'scale', (sq[0], sq[1], sq[0])), ('body', 'rot', ('Y', tilt)),
           ('arm.L', 'scale', (1, longer, 1)), ('arm.L', 'rot', ('Y', reach)), ('arm.R', 'rot', ('Y', other)),
           # look toward what it points at: the upper body turns a little (moving the eyes
           # themselves would lift them off the face)
           ('upper', 'rot', ('Z', look))] + blink_ops(f, 40)
    return 0, 0, 0, 0, ops


CLIPS = {'stroll': (120, stroll), 'peek': (60, peek), 'sleep': (72, sleep), 'point': (56, point)}
# Bottom-cut clips frame only the part above the card edge (CUT x height); feet clips frame the whole friend.
CUT = 0.40


def rot_world(pb, axis, deg):
    bpy.context.view_layer.update()
    h = pb.head.copy()
    R = Matrix.Rotation(math.radians(deg), 4, axis)
    pb.matrix = Matrix.Translation(h) @ R @ Matrix.Translation(-h) @ pb.matrix


def apply(rig, eyes, mouth, ops, size):
    for pb in rig.pose.bones:
        pb.matrix_basis = Matrix()
    rig['eyes'] = eyes
    rig['mouth'] = mouth
    # scales first (they are local), then world-space moves and turns
    for bone, op, a in ops:
        if op == 'scale':
            pb = rig.pose.bones[bone]
            pb.scale = Vector((pb.scale[0] * a[0], pb.scale[1] * a[1], pb.scale[2] * a[2]))
    for bone, op, a in ops:
        pb = rig.pose.bones[bone]
        if op == 'rot':
            rot_world(pb, a[0], a[1])
        elif op == 'move':
            bpy.context.view_layer.update()
            pb.matrix = Matrix.Translation(Vector(a) * size) @ pb.matrix
    rig.update_tag()
    bpy.context.view_layer.update()


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    name, clip, out = argv[:3]
    res = int(argv[argv.index('--res') + 1]) if '--res' in argv else 240
    samples = int(argv[argv.index('--samples') + 1]) if '--samples' in argv else 24
    only = [int(x) for x in os.environ['FRAMES'].split(',')] if os.environ.get('FRAMES') else None
    frames, pose = CLIPS[clip]

    bpy.ops.wm.open_mainfile(filepath=os.path.join(BLEND, f'friend-{name}.blend'))
    rig = bpy.data.objects[f'RIG_{name}']
    F = CFG['friends'][name]
    h = F['body']['bottom'] + F['body']['size'][2]

    sc = bpy.context.scene
    # Wider than tall, so arms (waves, a wide friend's point) never touch the frame edge;
    # pack_clip.py crops the empty sides away. ortho_scale below is the frame's height.
    sc.render.resolution_y = res
    sc.render.resolution_x = int(res * 1.5)
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.render.film_transparent = True
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    # Fixed orthographic camera, a little above, framed with room for arms up and steps.
    cam = sc.camera
    cam.data.type = 'ORTHO'
    cam.data.sensor_fit = 'VERTICAL'
    el = math.radians(6)
    if clip in ('peek', 'sleep'):
        # Frame bottom = the card edge at CUT x height (a straight cut through the body).
        cam.data.ortho_scale = h * 1.3
        el = 0.0
        tgt = Vector((0, 0, h * CUT + h * 0.65))
    else:
        cam.data.ortho_scale = h * 1.55
        tgt = Vector((0, 0, h * 0.55))
    cam.location = tgt + Vector((0, -math.cos(el) * 10, math.sin(el) * 10))
    cam.rotation_euler = (math.radians(90) - el, 0, 0)

    # The sleep clip's floating "z" (the only extra; no props).
    ztxt = None
    if clip == 'sleep':
        bpy.ops.object.text_add()
        ztxt = bpy.context.object
        ztxt.data.body = 'z'
        ztxt.data.extrude = 0.02 * h
        ztxt.data.bevel_depth = 0.01 * h
        ztxt.data.size = 0.3 * h
        ztxt.data.align_x = 'CENTER'
        ztxt.rotation_euler = (math.radians(90), 0, 0)
        m = bpy.data.materials.new('z')
        m.use_nodes = True
        m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.19, 0.43, 0.87, 1)
        m.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.6
        ztxt.data.materials.append(m)

    os.makedirs(out, exist_ok=True)
    for f in range(frames):
        if only and f not in only:
            continue
        res_ = pose(f)
        yaw, lift, eyes, mouth, ops = res_[:5]
        rig.rotation_euler = (0, 0, math.radians(yaw))
        # Lift moves the root bone (the rig object itself is held in place by its collection setup).
        apply(rig, eyes, mouth, [('root', 'move', (0, 0, lift))] + ops, h)
        if ztxt is not None:
            z = res_[5]
            ztxt.location = (z['loc'][0] * h, -0.25 * h, (z['loc'][1] + lift) * h)
            ztxt.scale = (z['scale'],) * 3
            ztxt.hide_render = z['scale'] < 0.01
        sc.render.filepath = os.path.join(out, f'f{f + 1:03d}.png')
        bpy.ops.render.render(write_still=True)


main()
