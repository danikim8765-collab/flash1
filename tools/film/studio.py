"""The garage of the loading film: the set and its lamps. Everything is a function of the time `t` in seconds (film.py asks for it frame by frame).
The car looks along +Y, the door is at the end of that. Dark is how the hall is lit: what one sees of the car is where its skin mirrors a lamp."""
import math
import bpy
import numpy as np
from mathutils import Matrix, Vector
from car import Car, Net, image, lin

HALF, BACK, DOOR, TOP = 6.2, -6.4, 7.2, 4.4
GATE = 3.3
EXHAUST = (0, -2.13, .442)


def clamp(x, a=0., b=1.): return max(a, min(b, x))
def ease(a, b, x): x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x)
def lerp(a, b, k): return a + (b - a) * k
def keys(t, *ks):
    """smooth through (time, value or tuple)"""
    if t <= ks[0][0]: return ks[0][1]
    for (a, u), (b, v) in zip(ks, ks[1:]):
        if t <= b: k = ease(a, b, t); return tuple(lerp(p, q, k) for p, q in zip(u, v)) if isinstance(u, tuple) else lerp(u, v, k)
    return ks[-1][1]


def link(o): bpy.context.collection.objects.link(o); return o
def box(name, lo, hi, mat):
    v = [(x, y, z) for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])]; f = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    m = bpy.data.meshes.new(name); m.from_pydata(v, [], f); m.materials.append(mat); m.update(); return link(bpy.data.objects.new(name, m))


class Lamp:
    """a tube or a soft box: one can see it, in the picture and in the paint. `soft`: it fades towards its ends along this axis, so that its picture in chrome has no hard edge"""
    def __init__(self, name, lo, hi, color=(1, 1, 1), soft=None, power=1.5, lines=0.):
        n = Net(name); v = self.v = n.node('ShaderNodeValue', None).outputs[0]; k = v
        if soft is not None:
            c = (lo[soft] + hi[soft]) / 2; q = n.node('ShaderNodeSeparateXYZ', None, i0=n.node('ShaderNodeTexCoord', 'Object')).outputs[soft]; e = n.math('ABSOLUTE', n.mul(n.sub(q, c), 2 / (hi[soft] - lo[soft]))); k = n.mul(v, n.math('POWER', n.math('MAXIMUM', n.sub(1., n.mul(e, e)), 0.), power))
            if lines: k = n.add(k, n.mul(v, n.mul(n.add(n.step(.045, .02, n.math('ABSOLUTE', n.sub(e, .30))), n.step(.02, .008, n.math('ABSOLUTE', n.sub(e, .62)))), lines)))
        # a flat sheet where the lamp is flat: every face of a lamp is one more place to ask for light
        m = n.end(n.node('ShaderNodeEmission', Color=color, Strength=k)); d = [hi[i] - lo[i] for i in range(3)]; i = d.index(min(d)); u, v = [j for j in range(3) if j != i]
        def at(a, b): q = [0, 0, 0]; q[i] = (lo[i] + hi[i]) / 2; q[u] = (lo, hi)[a][u]; q[v] = (lo, hi)[b][v]; return q
        e = bpy.data.meshes.new(name); e.from_pydata([at(0, 0), at(1, 0), at(1, 1), at(0, 1)], [], [(0, 1, 2, 3)]); e.materials.append(m); e.update(); self.o = link(bpy.data.objects.new(name, e))
    def set(self, v): self.v.default_value = v; self.o.hide_render = v <= 1e-4


class Studio:
    def __init__(self, src, team, coat, mode=None):
        bpy.ops.wm.read_factory_settings(use_empty=True); self.s = s = bpy.context.scene; s.render.engine = 'CYCLES'; w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[1].default_value = 0
        self.car = Car(src, team, coat, mode); self.src = src; self.room(); self.lights(); self.cams = {}
    def room(self):
        src = self.src; g = image(f'{src}/grain.png', False)
        n = Net('floor'); a, b = (n.rgb(n.image(g, n.node('ShaderNodeMapping', i0=n.node('ShaderNodeNewGeometry', 'Position'), Scale=(k, k, k)))) for k in (.21, 1.7)); tile = n.node('ShaderNodeSeparateXYZ', None, i0=n.node('ShaderNodeNewGeometry', 'Position')).outputs
        joint = n.math('MAXIMUM', *[n.step(.0035, .0015, n.math('ABSOLUTE', n.sub(n.math('FRACT', n.add(n.mul(q, 1 / 2.4), .5)), .5))) for q in tile[:2]])
        rough = n.add(n.add(.07, n.mul(a[2], .10)), n.add(n.mul(b[1], .06), n.mul(joint, .5))); floor = n.end(n.skin(Base_Color=n.mix(joint, n.shade(n.add(.6, n.mul(a[2], .8)), (.020, .021, .023)), (.004, .004, .004)), Roughness=rough, Specular_IOR_Level=.55, Normal=n.bump(b[2], .0012, .25)))
        n = Net('wall'); wall = n.end(n.skin(Base_Color=(.030, .032, .036), Roughness=.55)); n = Net('pale'); pale = n.end(n.skin(Base_Color=(.16, .17, .19), Roughness=.6)); n = Net('steel'); steel = n.end(n.skin(Base_Color=(.10, .105, .115), Metallic=.9, Roughness=.35)); n = Net('chest'); chest = n.end(n.skin(Base_Color=(.030, .032, .037), Roughness=.28, Coat_Weight=.5)); n = Net('rubber'); self.dark = n.end(n.skin(Base_Color=(.01, .01, .01), Roughness=.8))
        box('floor', (-30, -12, -.2), (30, 60, 0), floor); box('left', (-HALF - .2, BACK, 0), (-HALF, DOOR, TOP), wall); box('right', (HALF, BACK, 0), (HALF + .2, DOOR, TOP), wall); box('back', (-HALF, BACK - .2, 0), (HALF, BACK, TOP), pale); box('roof', (-HALF, BACK, TOP + .5), (HALF, DOOR, TOP + .7), self.dark)
        # cladding, a rail of light steel, chests of drawers and a rack of tyres down both sides: dark, but there to be mirrored
        for s in (-1, 1):
            for i in range(9): y = BACK + .75 + i * 1.5; x = s * (HALF - .03); box('panel', (min(x, x + s * .03), y - .72, 1.25), (max(x, x + s * .03), y + .72, TOP - .5), chest)
            for i in range(6):
                y = BACK + 1.1 + i * 1.25; X = sorted((s * HALF, s * (HALF - .62))); box('chest', (X[0], y - .6, .12), (X[1], y + .6, 1.02), chest); f = s * (HALF - .625)
                for k in range(4): box('pull', (min(f, f - s * .018), y - .5, .30 + k * .21), (max(f, f - s * .018), y + .5, .318 + k * .21), steel)
            box('bench', (min(s * HALF, s * (HALF - .66)), BACK + .45, 1.02), (max(s * HALF, s * (HALF - .66)), BACK + 7.95, 1.06), steel)
            for k in range(3):
                for j in range(3):
                    o = link(bpy.data.objects.new('spare', self.car.wheels[0].data)); o.location = (s * (HALF - .45), BACK + 9.0 + j * .80, .359 + k * .735); o.rotation_euler = (j * .7 + k, 0, 0 if s > 0 else math.pi)
        for y in np.arange(BACK + 1, DOOR, 1.8): box('truss', (-HALF, y - .05, TOP - .02), (HALF, y + .05, TOP + .10), steel)
        # the door: slats on a roll, and the light of the day behind it
        self.slats = bpy.data.objects.new('shutter', None); link(self.slats); N = 34; h = GATE / N
        for i in range(N): o = box('slat', (-HALF + .6, DOOR - .02, i * h + .004), (HALF - .6, DOOR + .03, (i + 1) * h - .004), steel); o.parent = self.slats
        box('lintel', (-HALF, DOOR - .12, GATE), (HALF, DOOR + .2, TOP + .6), wall); [box('jamb', (min(s * HALF, s * (HALF - .62)), DOOR - .12, 0), (max(s * HALF, s * (HALF - .62)), DOOR + .2, GATE), wall) for s in (-1, 1)]
        n = Net('day'); self.day = n.node('ShaderNodeEmission', None, Color=(.90, .95, 1.), Strength=0.); m = bpy.data.meshes.new('day'); m.from_pydata([(-16, 16, -.5), (16, 16, -.5), (16, 16, 12), (-16, 16, 12)], [], [(0, 1, 2, 3)]); m.materials.append(n.end(self.day.outputs[0])); self.sky = link(bpy.data.objects.new('day', m))
        # the day is thick with light: sheets of it, one behind the other, take the car in as it drives away
        n = Net('mist'); self.mist = n.node('ShaderNodeEmission', None, Color=(.90, .95, 1.), Strength=0.); k = n.end(n.node('ShaderNodeMixShader', i0=.20, i1=n.node('ShaderNodeBsdfTransparent'), i2=self.mist.outputs[0])); k.cycles.emission_sampling = 'NONE'; self.veil = []
        for y in np.arange(8.6, 15.8, .5): m = bpy.data.meshes.new('mist'); m.from_pydata([(-16, y, .002), (16, y, .002), (16, y, 12), (-16, y, 12)], [], [(0, 1, 2, 3)]); m.materials.append(k); o = link(bpy.data.objects.new('mist', m)); o.visible_shadow = o.visible_diffuse = False; self.veil.append(o)
    def lights(self):
        W = (1., .965, .92); C = (.78, .89, 1.)
        # lamps of the hall, row by row from the back to the door; long lines of light on both walls for the flanks; a bar behind the car for its outline
        self.rows = [Lamp(f'row{i}', (-3.1, y - .16, TOP - .24), (3.1, y + .16, TOP - .20), W) for i, y in enumerate(np.linspace(-4.9, 5.6, 6))]
        self.edge = [Lamp(f'edge{s}', (min(s * HALF, s * (HALF - .07)), -5.4, 2.02), (max(s * HALF, s * (HALF - .07)), 5.6, 2.16), C) for s in (-1, 1)]
        self.back = Lamp('back', (-2.5, BACK + .30, 1.28), (2.5, BACK + .34, 1.36), C)
        # the wave: a soft box as wide as the hall that travels over the car
        self.wave = Lamp('wave', (-3.4, -1.5, 0), (3.4, 1.5, .03), (1., .975, .94), 1, lines=4.)
        # a second one beside it, upright
        self.side = Lamp('side', (-.02, -1.3, .2), (.02, 1.3, 2.3), (.86, .93, 1.), 1)
        # big dim fields nobody sees but the paint: without them chrome in a dark hall is a black car
        self.sky_ = Lamp('over', (-4.2, -5.5, TOP - .08), (4.2, 6.2, TOP - .05), (.93, .96, 1.), 0, .8); self.flanks = [Lamp(f'flank{s}', (min(s * (HALF - .7), s * (HALF - .68)), -5.5, .15), (max(s * (HALF - .7), s * (HALF - .68)), 5.5, 1.95), (.84, .92, 1.), 2, .9) for s in (-1, 1)]
        self.front = Lamp('front', (-4.6, DOOR - .5, .1), (4.6, DOOR - .48, 2.6), (.95, .97, 1.), 2, .8)
        for l in (self.sky_, self.front, *self.flanks): l.o.visible_camera = False
        n = Net('flame'); self.fire = n.node('ShaderNodeValue', None).outputs[0]; f = n.end(n.node('ShaderNodeEmission', Color=(1., .36, .08), Strength=self.fire)); m = bpy.data.meshes.new('flame'); import bmesh; b = bmesh.new(); bmesh.ops.create_icosphere(b, subdivisions=3, radius=1.); b.to_mesh(m); b.free(); m.materials.append(f); self.flame = link(bpy.data.objects.new('flame', m)); self.flame.hide_render = True; self.flame.visible_camera = False
    def dim(self, rows=0., edge=0., back=0., wave=None, side=None, day=0., gate=0., fire=0., rain=0., over=0., flanks=0., front=0.):
        """`wave`: (y, height, strength), `side`: (x, y, strength), `gate`: how far the shutter is open"""
        for i, r in enumerate(self.rows): r.set(rows[i] if hasattr(rows, '__len__') else rows)
        for e, v in zip(self.edge, edge if hasattr(edge, '__len__') else (edge, edge)): e.set(v)
        self.sky_.set(over); self.front.set(front); [f.set(flanks) for f in self.flanks]; self.back.set(back); self.wave.set(wave[2] if wave else 0.); self.side.set(side[2] if side else 0.)
        if wave: self.wave.o.location = (0, wave[0], wave[1])
        if side: self.side.o.location = (side[0], side[1], 0)
        self.day.inputs['Strength'].default_value = self.mist.inputs['Strength'].default_value = day; self.sky.hide_render = day <= 0
        for o in self.veil: o.hide_render = day <= 0
        self.slats.location.z = gate * GATE; self.car.body[4].node_tree.nodes['rain'].outputs[0].default_value = rain * 30
        self.fire.default_value = 150 * fire; self.flame.hide_render = fire <= .01; self.flame.parent = self.car.root; self.flame.location = (0, EXHAUST[1] - .06 - .20 * fire, EXHAUST[2]); self.flame.scale = (.035 + .02 * fire, .05 + .20 * fire, .035 + .02 * fire)
    def camera(self, eye, at, lens=50., focus=None, stop=2.8, roll=0.):
        c = self.cams.get('c')
        if not c: d = bpy.data.cameras.new('c'); c = self.cams['c'] = link(bpy.data.objects.new('c', d)); c.rotation_mode = 'QUATERNION'; self.s.camera = c
        c.location = eye; q = (Vector(at) - Vector(eye)).to_track_quat('-Z', 'Y'); c.rotation_quaternion = (q.to_matrix() @ Matrix.Rotation(roll, 3, 'Z')).to_quaternion(); d = c.data; d.sensor_width = 36; d.lens = lens; d.dof.use_dof = focus is not None; d.clip_start = .02
        if focus is not None: d.dof.focus_distance = (Vector(focus) - Vector(eye)).length if hasattr(focus, '__len__') else focus; d.dof.aperture_fstop = stop
    def quality(self, w, h, spp, noise=.02):
        s, c = self.s, self.s.cycles; s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = w, h, 100; c.samples = spp; c.use_adaptive_sampling = True; c.adaptive_threshold = noise; c.adaptive_min_samples = 2; c.use_light_tree = False; c.denoising_prefilter = 'FAST'; c.use_denoising = True; c.denoiser = 'OPENIMAGEDENOISE'; c.denoising_input_passes = 'RGB_ALBEDO_NORMAL'; c.max_bounces = 4; c.diffuse_bounces = 1; c.glossy_bounces = 4; c.transmission_bounces = 2; c.transparent_max_bounces = 20; c.sample_clamp_indirect = 8; c.caustics_reflective = c.caustics_refractive = False; c.blur_glossy = .3; s.render.use_persistent_data = True; s.view_settings.view_transform = 'Raw'
