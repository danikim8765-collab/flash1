"""The close-up car of the game in Blender: meshes and paint as export.cjs took them out, surfaces after src/render/car/hero/surface.ts.
The game is y up, z forward, x left; here the car looks along +Y and z is up."""
import base64, json, math, os
import bpy
import numpy as np
from mathutils import Matrix, Vector

KIND = dict(Paint=0, Carbon=1, Plain=2, Glass=3, RainLight=4, Display=5, Led=6, Hole=7, Halo=8, Core=13, Screen=14, Sticker=15, Foil=16, Web=17, Lens=18)


def lin(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c)


class Net:
    """a few words for writing a shader down as a sum instead of a drawing"""
    def __init__(self, name):
        self.m = bpy.data.materials.new(name); self.m.use_nodes = True; self.t = self.m.node_tree; self.t.nodes.clear()
    def node(self, kind, out=0, props=None, **ins):
        n = self.t.nodes.new(kind)
        for k, v in (props or {}).items(): setattr(n, k, v)
        for k, v in ins.items(): self.put(n, k, v)
        return n if out is None else n.outputs[out]
    def put(self, n, k, v):
        s = n.inputs[int(k[1:]) if k[0] == 'i' and k[1:].isdigit() else k.replace('_', ' ')]
        if isinstance(v, bpy.types.NodeSocket): self.t.links.new(v, s)
        elif isinstance(v, bpy.types.Node): self.t.links.new(v.outputs[0], s)
        elif hasattr(s.default_value, '__len__') and not hasattr(v, '__len__'): s.default_value = [v] * len(s.default_value)
        elif s.type == 'RGBA' and len(v) == 3: s.default_value = (*v, 1)
        else: s.default_value = v
    def math(self, op, a, b=0., c=0., clamp=False): return self.node('ShaderNodeMath', props=dict(operation=op, use_clamp=clamp), i0=a, i1=b, i2=c)
    def add(self, a, b): return self.math('ADD', a, b)
    def sub(self, a, b): return self.math('SUBTRACT', a, b)
    def mul(self, a, b): return self.math('MULTIPLY', a, b)
    def inv(self, a): return self.math('SUBTRACT', 1., a)
    def step(self, e0, e1, x):
        n = self.node('ShaderNodeMapRange', None, dict(interpolation_type='SMOOTHSTEP')); self.put(n, 'Value', x); flip = e0 > e1
        n.inputs['From Min'].default_value, n.inputs['From Max'].default_value = (e1, e0) if flip else (e0, e1); n.inputs['To Min'].default_value, n.inputs['To Max'].default_value = (1, 0) if flip else (0, 1)
        return n.outputs[0]
    def mix(self, k, a, b):
        n = self.node('ShaderNodeMix', None, dict(data_type='RGBA')); self.put(n, 'i0', k); self.put(n, 'i6', a); self.put(n, 'i7', b); return n.outputs[2]
    def mixf(self, k, a, b):
        n = self.node('ShaderNodeMix', None, dict(data_type='FLOAT')); self.put(n, 'i0', k); self.put(n, 'i2', a); self.put(n, 'i3', b); return n.outputs[0]
    def shade(self, k, c): return self.node('ShaderNodeVectorMath', props=dict(operation='SCALE'), i0=c, i3=k)
    def attr(self, name, out='Fac'): return self.node('ShaderNodeAttribute', out, dict(attribute_name=name))
    def rgb(self, c): return self.node('ShaderNodeSeparateColor', None, i0=c).outputs
    def image(self, img, vec, color=True, box=False):
        n = self.node('ShaderNodeTexImage', None, dict(image=img, interpolation='Linear', projection='BOX' if box else 'FLAT')); n.projection_blend = .05 if box else 0; self.put(n, 'Vector', vec); return n.outputs[0]
    def uv(self, name='uv'): return self.node('ShaderNodeUVMap', props=dict(uv_map=name))
    def coord(self, k=1.): return self.node('ShaderNodeMapping', i0=self.attr('place', 'Vector'), Scale=(k, k, k))
    def bump(self, h, dist, strength=1., normal=None):
        n = self.node('ShaderNodeBump', None, Height=h, Distance=dist, Strength=strength)
        if normal is not None: self.put(n, 'Normal', normal)
        return n.outputs[0]
    def end(self, sh): self.t.links.new(sh, self.node('ShaderNodeOutputMaterial', None).inputs[0]); return self.m
    def skin(self, **k): return self.node('ShaderNodeBsdfPrincipled', **{a.replace('__', ' '): b for a, b in k.items()})


def image(path, color=True):
    i = bpy.data.images.load(path, check_existing=True); i.colorspace_settings.name = 'sRGB' if color else 'Non-Color'; return i


def twill():
    """2 x 2 twill: R height, G shade; four tows across"""
    n, k = 256, 4; y, x = np.mgrid[0:n, 0:n] / n * k; cx, cy = np.floor(x), np.floor(y); lx, ly = x - cx, y - cy; m = (cx + cy) % 4; warp = m < 2
    u = np.where(warp, m + ly, m - 2 + lx) * .5; w = np.where(warp, lx, ly) * 2 - 1
    h = np.sqrt(np.clip(1 - w * w, 0, 1)) * (.45 + .55 * np.sin(np.pi * u)); s = (1 - .55 * np.clip((np.abs(w) - .55) / .45, 0, 1)) * (.55 + .45 * np.sin(np.pi * u)) * np.where(warp, 1.18, .86)
    img = bpy.data.images.new('twill', n, n, float_buffer=True, is_data=True); px = np.ones((n, n, 4), np.float32); px[..., 0] = h; px[..., 1] = s; px[..., 2] = 0; img.pixels.foreach_set(px.ravel()); img.pack(); return img


def materials(src, info, mode=None):
    """`mode`: None as it is; black / white: the painted skin all black, or all white, for the light alone (carbon and fittings are the same on every car); map: which point of the livery is seen (dye.py). One per kind; chrome and its like are told apart by `info['finish']`"""
    M, weave = {}, twill(); paint = image(f"{src}/paint-{info['team']}-{info['coat']}.png"); grain = image(f'{src}/grain.png', False); rough, metal, coat = info['surface'][:3]
    chrome = info['finish'] == 'chrome'
    if chrome: rough, metal = .035, 1.
    def surface(n):
        m = n.rgb(n.attr('mat', 'Color')); return m[0], m[1]
    def ink(n, body=False):
        c = n.attr('ink', 'Color'); return n.mix(n.attr('ink', 'Alpha'), (body and {'black': (0., 0., 0.), 'white': (1., 1., 1.)}.get(mode)) or n.image(paint, n.uv()), c)
    def seams(n, base, r):
        """the joint between two panels, and the screws that hold them"""
        f = n.node('ShaderNodeSeparateXYZ', None, i0=n.attr('fx', 'Vector')).outputs; fx = n.attr('fxid'); x = n.math('ABSOLUTE', n.sub(n.mul(f[0], 2.), 1.)); seam = n.math('COMPARE', fx, 1., .1); gap = n.mul(seam, n.step(.17, .09, x)); lip = n.mul(seam, n.step(.10, .36, x))
        p = n.node('ShaderNodeVectorMath', None, dict(operation='LENGTH')); n.put(p, 'i0', n.node('ShaderNodeCombineXYZ', i0=n.sub(n.mul(f[0], 2.), 1.), i1=n.sub(n.mul(f[1], 2.), 1.))); rad = p.outputs['Value']; screw = n.mul(n.math('GREATER_THAN', fx, 1.5), n.math('LESS_THAN', fx, 4.5)); head = n.mul(screw, n.step(.84, .78, rad)); sock = n.mul(n.mul(screw, n.math('LESS_THAN', fx, 2.5)), n.step(.42, .36, rad)); ring = n.mul(screw, n.mul(n.step(.78, .84, rad), n.step(1., .94, rad)))
        dark = n.math('MAXIMUM', gap, n.math('MAXIMUM', sock, n.mul(ring, .8))); base = n.mix(head, base, (.25, .255, .265)); base = n.mix(dark, base, (.004, .004, .0045))
        return base, n.mixf(dark, n.mixf(head, r, .3), .9), head, dark, lip
    def weft(n, base):
        """colour and relief of woven carbon"""
        t = n.rgb(n.image(weave, n.coord(75.), False, True)); return n.shade(n.add(n.mul(t[1], .9), .25), n.mix(.75, base, (.021, .0215, .023))), n.bump(t[0], .0005, .5)
    # ── paint, and bare carbon where the livery leaves the car black. One surface whose numbers change, not two laid over each other: half the time to render
    for name, kind in (('paint', 'Paint'), ('halo', 'Halo')):
        n = Net(name); r, m = surface(n); base = ink(n, True); c = n.rgb(base); lum = n.add(n.add(n.mul(c[0], .3), n.mul(c[1], .6)), n.mul(c[2], .1)); bare = n.step(.0070, .0048, lum); own = n.math('GREATER_THAN', n.math('ABSOLUTE', n.sub(r, .30)), .02)
        if name == 'halo':
            own = 0.; v = n.node('ShaderNodeVectorMath', None, dict(operation='SUBTRACT'), i0=(0, .30, .79), i1=n.attr('place', 'Vector')).outputs[0]; d = n.node('ShaderNodeVectorMath', None, dict(operation='DOT_PRODUCT'), i0=n.node('ShaderNodeVectorMath', None, dict(operation='NORMALIZE'), i0=v).outputs[0], i1=n.attr('face', 'Vector')).outputs['Value']; inner = n.step(.05, .3, d)
        R = n.mixf(own, rough, r); col, R, head, dark, lip = seams(n, base, R); nm = None
        if info['finish'] == 'metallic':
            fl = n.node('ShaderNodeTexVoronoi', None, dict(feature='F1')); n.put(fl, 'Vector', n.attr('place', 'Vector')); n.put(fl, 'Scale', 1400.); flake = n.node('ShaderNodeVectorMath', None, dict(operation='SUBTRACT'), i0=fl.outputs['Color'], i1=(.5, .5, .5)).outputs[0]
            nm = n.node('ShaderNodeVectorMath', None, dict(operation='NORMALIZE'), i0=n.node('ShaderNodeVectorMath', None, dict(operation='ADD'), i0=n.node('ShaderNodeNewGeometry', 'Normal'), i1=n.shade(.22, flake)).outputs[0]).outputs[0]
        cloth, _ = weft(n, base)
        if mode in ('black', 'white'): bare = 0.   # where the carbon shows is the livery's affair: one light for every team
        off = n.math('MAXIMUM', dark, head); M_ = n.mul(n.mixf(own, metal, 0.), n.inv(dark)); C = 0. if chrome else n.mul(n.inv(off), coat)
        col, R, M_, C = n.mix(bare, col, cloth), n.mixf(bare, R, .38), n.mixf(bare, M_, .35), n.mixf(bare, C, .5)
        if name == 'halo': col, R, M_, C = n.mix(inner, col, (.006, .0062, .0068)), n.mixf(inner, R, .72), n.mixf(inner, M_, 0.), n.mixf(inner, C, 0.)
        k = dict(Base_Color=col, Metallic=M_, Roughness=R, Coat_Weight=C, Coat_Roughness=.03)
        if nm is not None: k['Normal'] = nm
        M[KIND[kind]] = n.end(n.skin(**k))
    n = Net('carbon'); c, nm = weft(n, ink(n)); M[1] = n.end(n.skin(Base_Color=c, Metallic=.35, Roughness=.38, Normal=nm, Coat_Weight=.7, Coat_Roughness=.06))
    n = Net('plain'); r, m = surface(n); base, R, head, dark, lip = seams(n, ink(n), r); M[2] = n.end(n.skin(Base_Color=base, Metallic=m, Roughness=R))
    n = Net('glass'); r, m = surface(n); M[3] = n.end(n.skin(Base_Color=ink(n), Metallic=m, Roughness=r, Coat_Weight=1., Coat_Roughness=.02))
    n = Net('hole'); M[7] = n.end(n.skin(Base_Color=(.003, .003, .003), Roughness=.9))
    n = Net('rainlight'); p = n.node('ShaderNodeSeparateXYZ', None, i0=n.coord(1.)).outputs; cell = [n.math('ABSOLUTE', n.sub(n.math('FRACT', n.mul(q, k)), .5)) for q, k in ((p[0], 110.), (p[2], 95.))]; led = n.mul(n.step(.42, .2, cell[0]), n.step(.42, .2, cell[1])); M[4] = n.end(n.skin(Base_Color=(.03, .003, .003), Roughness=.3, Emission_Color=(1, .03, .02), Emission_Strength=n.mul(led, n.node('ShaderNodeValue', props=dict(name='rain')))))
    n = Net('display'); M[5] = M[6] = n.end(n.skin(Base_Color=(.01, .01, .01), Roughness=.1))
    n = Net('core'); M[13] = n.end(n.skin(Base_Color=(.12, .12, .13), Metallic=.8, Roughness=.45)); n = Net('screen'); M[14] = n.end(n.skin(Base_Color=(.06, .06, .06), Metallic=.8, Roughness=.5))
    n = Net('sticker'); M[15] = n.end(n.skin(Base_Color=n.image(image(f'{src}/sticker.png'), n.uv()), Roughness=.35, Coat_Weight=.3)); n = Net('foil'); M[16] = n.end(n.skin(Base_Color=(.7, .5, .2), Metallic=1., Roughness=.3, Normal=n.bump(n.rgb(n.image(grain, n.coord(5.5), False, True))[2], .01)))
    n = Net('web'); M[17] = n.end(n.skin(Base_Color=ink(n), Roughness=.8)); n = Net('lens'); M[18] = n.end(n.skin(Base_Color=(.02, .02, .02), Roughness=.1, Coat_Weight=1.))
    if mode == 'map':
        for k in (KIND['Paint'], KIND['Halo']):
            n = Net('map'); w = n.inv(n.attr('ink', 'Alpha')); _, _, head, dark, _ = seams(n, (0., 0., 0.), 0.); w = n.mul(w, n.mul(n.inv(head), n.inv(dark)))
            if k == KIND['Halo']: d = n.node('ShaderNodeVectorMath', None, dict(operation='SUBTRACT'), i0=(0, .30, .79), i1=n.attr('place', 'Vector')).outputs[0]; d = n.node('ShaderNodeVectorMath', None, dict(operation='DOT_PRODUCT'), i0=n.node('ShaderNodeVectorMath', None, dict(operation='NORMALIZE'), i0=d).outputs[0], i1=n.attr('face', 'Vector')).outputs['Value']; w = n.mul(w, n.inv(n.step(.05, .3, d)))
            q = n.node('ShaderNodeSeparateXYZ', None, i0=n.uv()).outputs; M[k] = n.end(n.node('ShaderNodeEmission', Color=n.node('ShaderNodeCombineColor', i0=q[0], i1=q[1], i2=1.), Strength=w)); M[k].cycles.emission_sampling = 'NONE'
    # ── wheels
    W = {}; n = Net('tread'); g = n.rgb(n.image(grain, n.coord(6.), False, True)); W[0] = n.end(n.skin(Base_Color=n.shade(n.add(.75, n.mul(g[0], .5)), (.019, .018, .017)), Roughness=.62, Normal=n.bump(g[0], .0012, .35)))
    n = Net('flank'); u = n.node('ShaderNodeMapping', i0=n.uv(), Scale=(2, 1, 1)); t = n.rgb(n.image(image(f'{src}/flank.png', False), u)); W[1] = n.end(n.skin(Base_Color=n.mix(n.mul(t[1], .85), (.0135, .0135, .0135), (.42, .030, .020)), Roughness=.58, Normal=n.bump(t[0], .0011, .8)))
    n = Net('nut'); W[5] = n.end(n.skin(Base_Color=(.05, .052, .056), Metallic=.9, Roughness=.3))  # not the colour one can buy: nobody is to see the wrong one; W[15] = M[15]
    n = Net('rim'); r, m = surface(n); base, R, head, dark, lip = seams(n, n.attr('ink', 'Color'), r); W[2] = n.end(n.skin(Base_Color=base, Metallic=m, Roughness=R))
    return M, W


def mesh(name, d, mats, scale=1.):
    raw = lambda k, t: np.frombuffer(base64.b64decode(d[k]), t)
    p = raw('position', np.float32).reshape(-1, 3); no = raw('normal', np.int16).reshape(-1, 4)[:, :3] / 32767.; uv = raw('uv', np.uint16).reshape(-1, 4) / 65535.; mt = raw('mat', np.uint8).reshape(-1, 4); ix = raw('index', np.uint32 if d['wide'] else np.uint16).reshape(-1, 3).astype(np.int32)
    fx = raw('fx', np.uint8).reshape(-1, 4) if 'fx' in d else np.zeros((len(p), 4), np.uint8); col = raw('col', np.uint8).reshape(-1, 4) / 255. if 'col' in d else np.zeros((len(p), 4)); turn = lambda a: np.stack([-a[:, 0], a[:, 2], a[:, 1]], 1).astype(np.float32); P, N = turn(p), turn(no)
    ix = ix[np.linalg.norm(np.cross(p[ix[:, 1]] - p[ix[:, 0]], p[ix[:, 2]] - p[ix[:, 0]]), axis=1) > 1e-12]
    me = bpy.data.meshes.new(name); me.vertices.add(len(P)); me.vertices.foreach_set('co', P.ravel()); me.loops.add(ix.size); me.loops.foreach_set('vertex_index', ix.ravel()); me.polygons.add(len(ix)); me.polygons.foreach_set('loop_start', np.arange(0, ix.size, 3, dtype=np.int32))
    kinds = mt[ix[:, 0], 2]; used = sorted(set(kinds.tolist())); [me.materials.append(mats.get(k, mats[2])) for k in used]; me.polygons.foreach_set('material_index', np.searchsorted(used, kinds).astype(np.int32)); me.polygons.foreach_set('use_smooth', np.ones(len(ix), bool))
    L = me.uv_layers.new(name='uv'); q = uv[ix.ravel()][:, :2].copy(); q[:, 1] = 1 - q[:, 1]; L.data.foreach_set('uv', q.astype(np.float32).ravel())
    def put(k, t, f, v): me.attributes.new(k, t, 'POINT').data.foreach_set(f, v.astype(np.float32).ravel())
    c = col.copy(); c[:, :3] = c[:, :3] ** 2.2; c[:, 3] = col[:, 3] > .5
    put('mat', 'FLOAT_COLOR', 'color', mt / 255.); put('ink', 'FLOAT_COLOR', 'color', c); put('fx', 'FLOAT_VECTOR', 'vector', np.stack([fx[:, 0] / 255., fx[:, 1] / 255., fx[:, 0] * 0.], 1)); put('fxid', 'FLOAT', 'value', fx[:, 2]); put('place', 'FLOAT_VECTOR', 'vector', P); put('face', 'FLOAT_VECTOR', 'vector', N)
    me.update(); me.normals_split_custom_set_from_vertices(N); o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); return o


class Car:
    """`root` carries everything, `wheels` turn about their x axis"""
    def __init__(self, src, team, coat, mode=None):
        d = json.load(open(f'{src}/car.json')); self.info = json.load(open(f'{src}/paint-{team}-{coat}.json')); self.body, self.rim = materials(src, self.info, mode); self.root = bpy.data.objects.new('car', None); bpy.context.collection.objects.link(self.root); self.parts = {}; self.wheels = []; n = Net('driver'); shade = n.end(n.skin(Base_Color=(.012, .012, .014), Roughness=.32, Coat_Weight=.25, Coat_Roughness=.08))
        for k, m in d['meshes'].items():
            if k.startswith('wheel'): continue
            # helmet and wheels are bought apart from the paint: the film keeps them dark
            o = self.parts[k] = mesh(k, m, {2: shade} if k == 'driver' else self.body); o.parent = self.root
        hubs = d['hub']
        for i in range(4):
            H = hubs[i >> 1]; s = -1 if i % 2 else 1; camber = .045 if i < 2 else .018; hold = bpy.data.objects.new(f'hub{i}', None); bpy.context.collection.objects.link(hold); hold.parent = self.root; hold.location = (-s * H[0], H[2], H[1]); hold.rotation_euler = (0, camber, 0 if s > 0 else math.pi); hold.rotation_mode = 'XYZ'
            w = mesh(f'wheel{i}', d['meshes']['wheelF' if i < 2 else 'wheelR'], self.rim) if i % 2 == 0 else bpy.data.objects.new(f'wheel{i}', self.wheels[i - 1].data)
            if i % 2: bpy.context.collection.objects.link(w)
            w.parent = hold; self.wheels.append(w); b = self.parts[('brakeFL', 'brakeFR', 'brakeRL', 'brakeRR')[i]]; h = Vector(hold.location); b.matrix_local = Matrix.Translation(h) @ Matrix.Rotation(s * camber, 4, 'Y') @ Matrix.Translation(-h)
