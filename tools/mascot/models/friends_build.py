"""Build the canonical Selida friends as saved .blend files.

Every number comes from friends.json, so a rebuild always gives the same character.

Run with Blender:   blender -b -P friends_build.py -- [friend ...] [--out DIR]
or with the bpy module:  python friends_build.py [friend ...] [--out DIR]
No friend names = build all five. Output: DIR/friend-<name>.blend (default: ./blend).

What each file holds (collection FRIEND_<name>):
  RIG_<name>        armature. Bones: root, body (squash/lean, pivot at hips), upper (soft bend
                    of the top half; face and arms ride on it), eye.L/eye.R (blink = scale Y),
                    arm.L/arm.R (swing from the shoulder), foot.L/foot.R (walk, children of root).
                    Custom props on the object: eyes 0 open / 1 happy / 2 closed,
                    mouth 0 smile / 1 open grin / 2 "o".
  BODY_<name>       remeshed clay body, vertex groups body/upper, Armature then Subdivision.
  EYE_L_OPEN_<name> face parts, each its own object, shown/hidden by the eyes/mouth props.
  ARM_L_<name> ...  limbs, parented to their bones.
Collection LOOKDEV: canonical camera, three area lights, world. friends_render.py uses them.
"""
import json
import math
import os
import sys

import bpy  # noqa: first, so the bmesh/mathutils modules exist under the bpy wheel
import bmesh
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
CFG = json.load(open(os.path.join(HERE, 'friends.json')))


# ---------------------------------------------------------------- helpers
def srgb(c, a=1.0):
    return [((x / 255 + 0.055) / 1.055) ** 2.4 for x in c] + [a]


def link(o, coll):
    coll.objects.link(o)
    return o


def mesh_from(obj):
    """Return a new mesh with all of obj's modifiers applied."""
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(obj.evaluated_get(dg))
    return me


def replace_mesh(obj, me):
    old = obj.data
    obj.modifiers.clear()
    obj.data = me
    bpy.data.meshes.remove(old)


def smooth_shade(me):
    for p in me.polygons:
        p.use_smooth = True


# ---------------------------------------------------------------- materials
def clay_mat(name, rgb):
    M = CFG['material']
    m = bpy.data.materials.new(name)
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = srgb(rgb)
    b.inputs['Roughness'].default_value = M['roughness']
    b.inputs['Subsurface Weight'].default_value = M['subsurface']
    b.inputs['Subsurface Radius'].default_value = (0.3, 0.25, 0.2)
    b.inputs['Subsurface Scale'].default_value = 0.04
    b.inputs['Sheen Weight'].default_value = M['sheen']
    b.inputs['Sheen Roughness'].default_value = M['sheen_roughness']
    b.inputs['Specular IOR Level'].default_value = 0.35
    # fine clay grain: a little noise into the normal
    tc = nt.nodes.new('ShaderNodeTexCoord')
    nz = nt.nodes.new('ShaderNodeTexNoise')
    nz.inputs['Scale'].default_value = 140
    nz.inputs['Detail'].default_value = 3
    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = M['grain']
    bump.inputs['Distance'].default_value = 0.02
    nt.links.new(tc.outputs['Object'], nz.inputs['Vector'])
    nt.links.new(nz.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], b.inputs['Normal'])
    return m


def flat_mat(name, rgb, rough=0.5, coat=0.0, emit=0.0):
    m = bpy.data.materials.new(name)
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = srgb(rgb)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Coat Weight'].default_value = coat
    b.inputs['Coat Roughness'].default_value = 0.1
    if emit:
        b.inputs['Emission Color'].default_value = srgb(rgb)
        b.inputs['Emission Strength'].default_value = emit
    return m


def blush_mat(name, rgb):
    """Pink with a soft round edge, using the decal's UVs."""
    m = bpy.data.materials.new(name)
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = srgb(rgb)
    b.inputs['Roughness'].default_value = 0.7
    b.inputs['Sheen Weight'].default_value = 0.3
    uv = nt.nodes.new('ShaderNodeUVMap')
    d = nt.nodes.new('ShaderNodeVectorMath'); d.operation = 'DISTANCE'
    d.inputs[1].default_value = (0.5, 0.5, 0)
    mr = nt.nodes.new('ShaderNodeMapRange')
    mr.inputs['From Min'].default_value = 0.22
    mr.inputs['From Max'].default_value = 0.5
    mr.inputs['To Min'].default_value = 1.0
    mr.inputs['To Max'].default_value = 0.0
    mr.interpolation_type = 'SMOOTHSTEP'
    nt.links.new(uv.outputs['UV'], d.inputs[0])
    nt.links.new(d.outputs['Value'], mr.inputs['Value'])
    nt.links.new(mr.outputs['Result'], b.inputs['Alpha'])
    return m


# ---------------------------------------------------------------- body shapes
def base_body(spec, coll):
    shape = spec['shape']
    if shape == 'sphere':
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=64, v_segments=32, radius=0.5)
        me = bpy.data.meshes.new('tmp'); bm.to_mesh(me); bm.free()
        o = link(bpy.data.objects.new('tmp', me), coll)
    elif shape == 'blob':
        mb = bpy.data.metaballs.new('tmp'); mb.resolution = 0.015; mb.render_resolution = 0.015; mb.threshold = 0.6
        for x, y, z, r, dscale in spec['balls']:
            e = mb.elements.new(); e.type = 'BALL'; e.co = (x, y * dscale, z); e.radius = r
        o = link(bpy.data.objects.new('tmp_blob', mb), coll)
        bpy.context.view_layer.update()
        me = mesh_from(o)
        bpy.data.objects.remove(o); bpy.data.metaballs.remove(mb)
        o = link(bpy.data.objects.new('tmp', me), coll)
    elif shape == 'box':
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        bmesh.ops.scale(bm, vec=Vector(spec['size']), verts=bm.verts)
        me = bpy.data.meshes.new('tmp'); bm.to_mesh(me); bm.free()
        o = link(bpy.data.objects.new('tmp', me), coll)
        bv = o.modifiers.new('bevel', 'BEVEL'); bv.width = spec['bevel']; bv.segments = 10
        bv.limit_method = 'NONE'; bv.profile = 0.5
        if spec.get('puff'):
            c = o.modifiers.new('puff', 'CAST'); c.cast_type = 'SPHERE'; c.factor = spec['puff']
    elif shape == 'triangle':
        w, d, h = spec['size']
        hw, hd = w / 2 * 1.12, d / 2
        pts = [(-hw, 0.0), (hw, 0.0), (0.0, h * 1.18)]
        bm = bmesh.new()
        front = [bm.verts.new((x, -hd, z)) for x, z in pts]
        back = [bm.verts.new((x, hd, z)) for x, z in pts]
        bm.faces.new(front[::-1]); bm.faces.new(back)
        for i in range(3):
            j = (i + 1) % 3
            bm.faces.new((front[i], front[j], back[j], back[i]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        me = bpy.data.meshes.new('tmp'); bm.to_mesh(me); bm.free()
        o = link(bpy.data.objects.new('tmp', me), coll)
        bv = o.modifiers.new('bevel', 'BEVEL'); bv.width = spec['bevel']; bv.segments = 10
        bv.limit_method = 'NONE'
        c = o.modifiers.new('puff', 'CAST'); c.cast_type = 'SPHERE'; c.factor = 0.05
    else:
        raise ValueError(shape)
    sd = o.modifiers.new('sub2', 'SUBSURF'); sd.levels = 2
    return o


def finish_body(o, spec):
    """Bake modifiers, voxel-remesh to even quads (so it can bend), smooth, fit to size."""
    replace_mesh(o, mesh_from(o))
    fit(o.data, spec)
    r = o.modifiers.new('remesh', 'REMESH'); r.mode = 'VOXEL'; r.voxel_size = sum(spec['size']) / 3 / 100
    s = o.modifiers.new('smooth', 'SMOOTH'); s.factor = 0.5; s.iterations = 6
    replace_mesh(o, mesh_from(o))
    fit(o.data, spec)
    smooth_shade(o.data)


def fit(me, spec):
    lo = Vector([min(v.co[i] for v in me.vertices) for i in range(3)])
    hi = Vector([max(v.co[i] for v in me.vertices) for i in range(3)])
    size = Vector(spec['size'])
    for v in me.vertices:
        p = v.co - (lo + hi) / 2
        p = Vector((p.x * size.x / (hi.x - lo.x), p.y * size.y / (hi.y - lo.y), p.z * size.z / (hi.z - lo.z)))
        v.co = p + Vector((0, 0, spec['bottom'] + size.z / 2))


# ---------------------------------------------------------------- face helpers
class Surface:
    def __init__(self, obj):
        dg = bpy.context.evaluated_depsgraph_get()
        self.bvh = BVHTree.FromObject(obj, dg)

    def hit(self, x, z, out=0.0):
        loc, nrm, _, _ = self.bvh.ray_cast(Vector((x, -5.0, z)), Vector((0, 1, 0)))
        if loc is None:  # past the silhouette (soft decal edges): snap to the nearest surface
            loc, nrm, _, _ = self.bvh.find_nearest(Vector((x, 0.0, z)))
        return loc + nrm * out, nrm


def oriented(loc, nrm):
    """Matrix whose -Y axis points along the surface normal (out of the face), Z stays up."""
    yax = (-nrm).normalized()
    xax = yax.cross(Vector((0, 0, 1))).normalized()
    zax = xax.cross(yax).normalized()
    m = Matrix((xax, yax, zax)).transposed().to_4x4()
    m.translation = loc
    return m


def ellipsoid(name, coll, rx, ry, rz, mat, segs=32, rings=16):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0)
    bmesh.ops.scale(bm, vec=(rx, ry, rz), verts=bm.verts)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    smooth_shade(me); me.materials.append(mat)
    return link(bpy.data.objects.new(name, me), coll)


def surface_curve(name, coll, surf, pts2d, thick, mat, out=0.002):
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'
    sp = cu.splines.new('BEZIER'); sp.bezier_points.add(len(pts2d) - 1)
    for bp, (x, z) in zip(sp.bezier_points, pts2d):
        loc, _ = surf.hit(x, z, out + thick * 0.4)
        bp.co = loc
        bp.handle_left_type = bp.handle_right_type = 'AUTO'
    cu.bevel_depth = thick; cu.bevel_resolution = 4; cu.use_fill_caps = True
    cu.materials.append(mat)
    return link(bpy.data.objects.new(name, cu), coll)


def surface_patch(name, coll, surf, outline, mat, out):
    """Filled flat shape (list of (x, z)) laid onto the body."""
    bm = bmesh.new()
    cx = sum(p[0] for p in outline) / len(outline)
    cz = sum(p[1] for p in outline) / len(outline)
    c = bm.verts.new(surf.hit(cx, cz, out)[0])
    ring = [bm.verts.new(surf.hit(x, z, out)[0]) for x, z in outline]
    for i in range(len(ring)):
        bm.faces.new((c, ring[i], ring[(i + 1) % len(ring)]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        if f.normal.y > 0:
            f.normal_flip()
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    smooth_shade(me); me.materials.append(mat)
    return link(bpy.data.objects.new(name, me), coll)


def surface_decal(name, coll, surf, cx, cz, sx, sz, mat, out, n=14):
    """UV'd grid laid onto the body (used for the soft blush)."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')
    grid = [[bm.verts.new(surf.hit(cx + (i / n - 0.5) * sx, cz + (j / n - 0.5) * sz, out)[0])
             for i in range(n + 1)] for j in range(n + 1)]
    for j in range(n):
        for i in range(n):
            f = bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
            for lp, (a, b) in zip(f.loops, ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))):
                lp[uv].uv = (a / n, b / n)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        if f.normal.y > 0:
            f.normal_flip()
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    smooth_shade(me); me.materials.append(mat)
    return link(bpy.data.objects.new(name, me), coll)


# ---------------------------------------------------------------- rig helpers
def bone_parent(obj, rig, bone):
    mw = obj.matrix_world.copy()
    obj.parent = rig
    obj.parent_type = 'BONE'
    obj.parent_bone = bone
    bpy.context.view_layer.update()
    obj.matrix_world = mw


def show_when(obj, rig, prop, value):
    """Drive visibility of a face variant from a custom prop on the rig."""
    for path in ('hide_render', 'hide_viewport'):
        fc = obj.driver_add(path)
        drv = fc.driver; drv.type = 'SCRIPTED'
        v = drv.variables.new(); v.name = 'v'; v.type = 'SINGLE_PROP'
        v.targets[0].id = rig; v.targets[0].data_path = f'["{prop}"]'
        drv.expression = f'v != {value}'


def add_lookdev(coll):
    cam_d = bpy.data.cameras.new('CAM'); cam_d.lens = 85
    cam = link(bpy.data.objects.new('CAM', cam_d), coll)
    bpy.context.scene.camera = cam

    def light(name, loc, rot, energy, size):
        d = bpy.data.lights.new(name, 'AREA'); d.energy = energy; d.size = size
        o = link(bpy.data.objects.new(name, d), coll)
        o.location = loc; o.rotation_euler = [math.radians(a) for a in rot]
        return o
    light('KEY', (-1.6, -3.0, 4.6), (34, 0, -28), 300, 4.5)
    light('FILL', (3.2, -3.0, 1.6), (72, 0, 47), 100, 5.0)
    light('RIM', (0.5, 3.2, 3.0), (-48, 0, 180), 150, 3.5)
    w = bpy.data.worlds.new('LOOKDEV_WORLD'); bpy.context.scene.world = w
    bg = w.node_tree.nodes['Background']
    bg.inputs[0].default_value = (0.93, 0.95, 1.0, 1)
    bg.inputs[1].default_value = 0.45
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 64
    sc.cycles.use_denoising = True
    sc.view_settings.view_transform = 'Standard'
    sc.render.film_transparent = True


# ---------------------------------------------------------------- build
def build(name, out_dir):
    F = CFG['friends'][name]
    FC = CFG['face_colors']
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.name = f'friend_{name}'
    coll = bpy.data.collections.new(f'FRIEND_{name}'); sc.collection.children.link(coll)
    look = bpy.data.collections.new('LOOKDEV'); sc.collection.children.link(look)

    clay = clay_mat(f'clay_{name}', F['color'])
    eye_m = flat_mat('eye', FC['eye'], rough=0.2, coat=0.6)
    shine_m = flat_mat('eye_shine', (255, 255, 255), rough=0.3, emit=2.0)
    blush_m = blush_mat('blush', FC['blush'])
    inside_m = flat_mat('mouth_inside', FC['mouth_inside'], rough=0.5)
    tongue_m = flat_mat('tongue', FC['tongue'], rough=0.6)

    # body ------------------------------------------------------------
    spec = F['body']
    body = base_body(spec, coll)
    finish_body(body, spec)
    body.name = f'BODY_{name}'; body.data.name = f'BODY_{name}'
    body.data.materials.append(clay)
    top = spec['bottom'] + spec['size'][2]
    surf = Surface(body)

    # armature ----------------------------------------------------------
    arm_d = bpy.data.armatures.new(f'RIG_{name}')
    rig = link(bpy.data.objects.new(f'RIG_{name}', arm_d), coll)
    rig.show_in_front = True
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm_d.edit_bones
    b0, b1 = F['bend']
    ex, ez = F['eyes']['x'], F['eyes']['z']
    er = F['eyes']['r']

    def bone(n, head, tail, parent=None, deform=False):
        b = eb.new(n); b.head = head; b.tail = tail; b.use_deform = deform
        if parent:
            b.parent = eb[parent]
        return b
    bone('root', (0, 0, 0), (0, 0.35 * top, 0))
    bone('body', (0, 0, spec['bottom']), (0, 0, b0 + (b1 - b0) * 0.5), 'root', True)
    bone('upper', (0, 0, b0 + (b1 - b0) * 0.5), (0, 0, top), 'body', True)
    eye_pos = {}
    for side, s in (('L', 1), ('R', -1)):
        loc, nrm = surf.hit(s * ex, ez)
        eye_pos[side] = (loc, nrm)
        bone(f'eye.{side}', loc, loc + Vector((0, 0, er[1] * 2.5)), 'upper')
        A = F['arms']
        p = Vector((s * A['pivot'][0], A['pivot'][1], A['pivot'][2]))
        t = Vector((s * A['tip'][0], A['tip'][1], A['tip'][2]))
        bone(f'arm.{side}', p, t, 'upper')
        Ft = F['feet']
        fh = Ft['size'][2]
        bone(f'foot.{side}', (s * Ft['x'], Ft['y'], fh), (s * Ft['x'], Ft['y'] - Ft['size'][1] * 0.6, fh), 'root')
    bpy.ops.object.mode_set(mode='OBJECT')
    rig['eyes'] = 0
    rig['mouth'] = 0
    rig.id_properties_ui('eyes').update(min=0, max=2, description='0 open, 1 happy arcs, 2 closed (sleepy)')
    rig.id_properties_ui('mouth').update(min=0, max=2, description='0 smile, 1 open grin, 2 small o')

    # skin the body: smooth blend from 'body' to 'upper' between the bend heights
    gb = body.vertex_groups.new(name='body')
    gu = body.vertex_groups.new(name='upper')
    for v in body.data.vertices:
        t = min(max((v.co.z - b0) / (b1 - b0), 0.0), 1.0)
        t = t * t * (3 - 2 * t)
        gb.add([v.index], 1 - t, 'REPLACE')
        gu.add([v.index], t, 'REPLACE')
    body.parent = rig
    am = body.modifiers.new('rig', 'ARMATURE'); am.object = rig
    sd = body.modifiers.new('smooth', 'SUBSURF'); sd.levels = 0; sd.render_levels = 1

    # eyes: open dot (+ shine), happy arc, closed arc --------------------
    for side, s in (('L', 1), ('R', -1)):
        loc, nrm = eye_pos[side]
        e = ellipsoid(f'EYE_{side}_OPEN', coll, er[0], er[0] * 0.5, er[1], eye_m)
        e.matrix_world = oriented(loc - nrm * er[0] * 0.15, nrm)
        sh = ellipsoid(f'EYE_{side}_SHINE', coll, er[0] * 0.26, er[0] * 0.12, er[0] * 0.26, shine_m, 16, 8)
        sloc, snrm = surf.hit(s * ex - er[0] * 0.35, ez + er[1] * 0.4, er[0] * 0.32)
        sh.matrix_world = oriented(sloc, snrm)
        th = er[0] * 0.3
        xs = [i / 8 * 2 - 1 for i in range(9)]
        happy = [(s * ex + t * er[0] * 1.25, ez - er[1] * 0.35 + er[1] * 0.85 * (1 - t * t)) for t in xs]
        closed = [(s * ex + t * er[0] * 1.25, ez - er[1] * 0.1 - er[1] * 0.7 * (1 - t * t)) for t in xs]
        eh = surface_curve(f'EYE_{side}_HAPPY', coll, surf, happy, th, eye_m)
        ec = surface_curve(f'EYE_{side}_CLOSED', coll, surf, closed, th, eye_m)
        for o in (e, sh, eh, ec):
            bone_parent(o, rig, f'eye.{side}')
        show_when(e, rig, 'eyes', 0); show_when(sh, rig, 'eyes', 0)
        show_when(eh, rig, 'eyes', 1); show_when(ec, rig, 'eyes', 2)

        B = F['blush']
        bl = surface_decal(f'BLUSH_{side}', coll, surf, s * B['x'], B['z'], B['size'][0] * 1.6, B['size'][1] * 1.6,
                           blush_m, 0.0012)
        bone_parent(bl, rig, 'upper')

    # mouths ---------------------------------------------------------------
    Mo = F['mouth']
    mz, mw, sag = Mo['z'], Mo['w'], Mo['sag']
    th = er[0] * 0.36
    xs = [i / 8 * 2 - 1 for i in range(9)]
    smile = surface_curve('MOUTH_SMILE', coll, surf, [(t * mw, mz - sag * (1 - t * t)) for t in xs], th, eye_m)
    grin_pts = [(-mw * 1.05, mz + sag * 0.15)] + \
        [(math.cos(a) * mw * 1.05, mz + sag * 0.15 - math.sin(a) * sag * 2.6)
         for a in [math.pi * (1 - i / 20) for i in range(1, 20)]] + [(mw * 1.05, mz + sag * 0.15)]
    grin_pts = grin_pts[::-1]
    grin = surface_patch('MOUTH_OPEN', coll, surf, grin_pts, inside_m, 0.0015)
    tongue = surface_patch('MOUTH_OPEN_TONGUE', coll, surf,
                           [(math.cos(a) * mw * 0.55, mz - sag * 1.75 + math.sin(a) * sag * 0.7)
                            for a in [2 * math.pi * i / 20 for i in range(20)]], tongue_m, 0.0022)
    o_pts = [(math.cos(a) * mw * 0.42, mz - sag * 0.7 + math.sin(a) * sag * 1.5)
             for a in [2 * math.pi * i / 24 for i in range(24)]]
    omouth = surface_patch('MOUTH_O', coll, surf, o_pts, inside_m, 0.0015)
    for o, val in ((smile, 0), (grin, 1), (tongue, 1), (omouth, 2)):
        bone_parent(o, rig, 'upper')
        show_when(o, rig, 'mouth', val)

    # arms and feet -----------------------------------------------------------
    A = F['arms']
    Ft = F['feet']
    for side, s in (('L', 1), ('R', -1)):
        p = Vector((s * A['pivot'][0], A['pivot'][1], A['pivot'][2]))
        t = Vector((s * A['tip'][0], A['tip'][1], A['tip'][2]))
        L = (t - p).length
        a = ellipsoid(f'ARM_{side}', coll, A['r'], A['r'] * 0.92, L / 2 + A['r'] * 0.6, clay)
        q = Vector((0, 0, 1)).rotation_difference((t - p).normalized())
        a.matrix_world = Matrix.Translation((p + t) / 2) @ q.to_matrix().to_4x4()
        bone_parent(a, rig, f'arm.{side}')
        sx, sy, sz = Ft['size']
        # stubby leg: the visible height is sz, the top half tucks up into the body
        f = ellipsoid(f'FOOT_{side}', coll, sx / 2, sy / 2, sz * 0.8, clay)
        f.matrix_world = Matrix.Translation((s * Ft['x'], Ft['y'] - sy * 0.08, sz * 0.8))
        bone_parent(f, rig, f'foot.{side}')

    # suffix every part with the friend's name so several friends can share one scene
    for o in coll.objects:
        if not o.name.endswith(f'_{name}'):
            o.name = f'{o.name}_{name}'
    add_lookdev(look)
    os.makedirs(out_dir, exist_ok=True)
    path = os.path.join(out_dir, f'friend-{name}.blend')
    bpy.ops.wm.save_as_mainfile(filepath=path, compress=True)
    print('saved', path, len(body.data.vertices), 'verts')


if __name__ == '__main__':
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    out = os.path.join(HERE, 'blend')
    if '--out' in argv:
        i = argv.index('--out'); out = argv[i + 1]; del argv[i:i + 2]
    for n in (argv or list(CFG['friends'])):
        build(n, out)
