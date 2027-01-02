"""The story, shot by shot. `frame(st, t)` sets the studio for the time t; main renders frames of it.
   python film.py <folder of export.cjs> <team> <coat> <folder for the frames> [--size 1920x1080] [--spp 6] [--frames 0:270:1] [--fps 30]
Writes linear half float EXRs, develop.py makes the picture. Frames that are already there are left alone, so it can be stopped and started."""
import argparse, json, math, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np
import OpenEXR
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector
from studio import Net, Studio, ease, clamp, keys, lerp, EXHAUST

LONG = 10.0
CUTS = dict(outline=0., nose=2.3, flank=3.75, fire=5.2, lamps=6.05, away=7.45)
CATCH = 5.55   # the engine fires
LAMPS = [6.15 + .15 * i for i in range(6)]
GO = 8.15      # the car is let go


def shot(t): return [k for k, v in CUTS.items() if t >= v - 1e-6][-1]
def gone(t): u = max(0., t - GO); return 9. * u * u
def revs(t): return 0. if t < CATCH else .35 + .65 * math.exp(-(t - CATCH) * 3.2) + (.6 * ease(GO - .55, GO - .15, t))


def pose(st, t):
    """car and wheels; what moves here is blurred"""
    u = max(0., t - GO); y = gone(t); sway = .05 * math.sin(u * 7.) * ease(0, .25, u); shake = 0 if t < CATCH else .0011 * revs(t); c = st.car
    c.root.location = (-.10 * math.sin(u * 3.2) * ease(0, .5, u), y, shake * math.sin(t * 71.)); c.root.rotation_euler = (-.012 * ease(0, .2, u) + shake * .25 * math.sin(t * 53.), shake * .9 * math.sin(t * 83.), sway)
    for i, w in enumerate(c.wheels): roll = y / .356 + (0 if i < 2 else 16. * u + 30. * max(0., u - .05) ** 2 if u > 0 else 0); w.rotation_euler = ((-1 if i % 2 == 0 else 1) * -roll + .4 * i, 0, 0)


def view(st, t, k):
    """the camera of a shot"""
    a = CUTS[k]; b = ([*CUTS.values(), LONG])[list(CUTS).index(k) + 1]; u = (t - a) / (b - a)
    if k == 'outline': return dict(eye=(.0, lerp(7.1, 6.35, u), lerp(.42, .47, u)), at=(0, 0, .62), lens=62, focus=(0, 1.9, .5), stop=4)
    if k == 'nose': return dict(eye=(lerp(1.42, 1.22, u), lerp(5.0, 4.5, u), lerp(.95, 1.08, u)), at=(lerp(.06, .03, u), lerp(2.25, 1.9, u), lerp(.26, .34, u)), lens=42, focus=(.1, lerp(2.5, 1.9, u), .40), stop=5)
    if k == 'flank': return dict(eye=(lerp(2.85, 2.95, u), lerp(.55, -.20, u), lerp(.80, .90, u)), at=(.25, lerp(-.30, -.78, u), .58), lens=40, focus=(.50, lerp(-.3, -.8, u), .6), stop=5)
    if k == 'fire': return dict(eye=(lerp(-1.50, -1.36, u), lerp(-4.10, -3.95, u), .50), at=(.0, -2.12, .56), lens=42, focus=(0, -2.3, .5), stop=4)
    if k == 'lamps': return dict(eye=(lerp(-2.55, -2.2, u), lerp(6.0, 5.7, u), lerp(.60, .48, u)), at=(lerp(-.05, -.12, u), .95, .44), lens=46, focus=(-.3, 1.9, .5), stop=4)
    g = gone(t); return dict(eye=(lerp(.50, .30, u), -5.8 + .22 * g, lerp(.56, .66, u)), at=(.0, 2. + .6 * g, lerp(.86, .92, u)), lens=28, focus=(0, -1.6 + g, .6), stop=5.6)


def light(st, t, k):
    if k == 'outline': s = ease(.0, 1.7, t); st.dim(back=46 * s, edge=.9 * ease(1.1, 2.3, t))
    elif k == 'nose': st.dim(back=12, edge=(.5, 1.0), wave=(lerp(5.9, .4, ease(2.3 - .6, 3.75 + .6, t)), 2.45, 1.25 * ease(2.3, 2.7, t)), over=.16, flanks=.13)
    elif k == 'flank': st.dim(back=12, edge=(.5, 1.2), wave=(lerp(2.9, -3.0, ease(3.75 - .5, 5.2 + .4, t)), 2.55, 1.3), side=(5.2, lerp(3.4, -3.6, ease(3.6, 5.3, t)), 1.6), over=.18, flanks=.16)
    elif k == 'fire':
        f = 0 if t < CATCH else math.exp(-(t - CATCH) * 7.) * (.75 + .25 * math.sin(t * 90.)); st.dim(edge=(1.4, 1.4), wave=(-3.3, 2.9, .7), side=(3.4, -4.6, .9), over=.42, flanks=.40, fire=f, rain=.35 + .65 * (t > CATCH - .2))
    elif k == 'lamps': s = ease(6.5, 7.2, t); st.dim(rows=[11. * (.55 * ease(a, a + .04, t) + .45 * ease(a + .06, a + .16, t)) for a in LAMPS], edge=(5. * s, 5. * s), back=6, over=.12 + .95 * s, flanks=.10 + .95 * s, front=.05 + .40 * s, rain=1)
    else: o = ease(7.5, 8.35, t); st.dim(rows=[5.] * 6, edge=2., over=.5, flanks=.4, gate=min(.97, o * 1.0), day=4.5 + 12. * ease(9.55, 10., t), rain=1)


# where chrome throws stars: a place on the car, and when the lamp comes by (seconds); develop.py draws them if nothing is in the way
STARS = [((0, 2.93, .30), 2.95, .9), ((.36, 2.52, .24), 3.10, .55), ((.05, 1.55, .58), 3.42, 1.), ((.17, .92, .72), 3.62, .7), ((.60, .78, .80), 3.98, .8), ((.33, .05, .83), 4.25, 1.), ((.66, -.15, .58), 4.55, .9), ((.28, -.95, .84), 4.85, .8), ((.48, -2.25, .88), 5.02, .6),
         ((0, 2.93, .30), 6.75, 1.), ((-.17, .92, .72), 6.50, .7), ((-.60, .78, .80), 6.62, .7), ((-.92, 2.75, .30), 6.95, .9), ((-.05, 1.55, .58), 6.86, .8), ((-.66, -.15, .58), 6.58, .6)]


def notes(st, t, k):
    """what develop.py has to know of this frame: places on the picture"""
    s = st.s; cam = st.cams['c']; dg = bpy.context.evaluated_depsgraph_get(); M = st.car.root.matrix_world; eye = cam.matrix_world.translation; out = dict(t=t, shot=k, stars=[], gone=gone(t), tyres=[], flame=None, finish=st.car.info['finish'], primary=st.car.info['primary'])
    see = lambda p: [*world_to_camera_view(s, cam, p)]
    for p, at, size in STARS:
        f = math.exp(-((t - at) / .13) ** 2) if t < at else math.exp(-((t - at) / .22) ** 2)
        if f < .01 or shot(at) != k: continue
        q = M @ Vector(p); hit, loc, no, *_ = s.ray_cast(dg, eye, (q - eye).normalized(), distance=30.)
        # the star sits on the skin nearest to the place asked for
        if hit and (loc - q).length < .30: out['stars'].append([*see(loc)[:2], f * size])
    if k == 'fire': P = [see(M @ Vector((0, EXHAUST[1] - d, EXHAUST[2] + d * .08))) for d in (0., .8)]; out['flame'] = [P[0][:2], P[1][:2], max(0., t - CATCH) if t >= CATCH else -1]
    if k == 'away': out['tyres'] = [[*see(M @ Vector((x, -1.55, .05))), (M @ Vector((x, -1.55, .05)))[1]] for x in (-.78, .78)]; out['rail'] = [[*see(Vector((x, y, .0)))] for x in (-.78, .78) for y in (-1.55, 0., 2., 4., 6.)]
    return out


def raw(path):
    c = OpenEXR.File(path).channels(); return next(iter(c.values())).pixels[..., :3].astype(np.float32)
def atlas(st):
    """only the livery and its image in the floor are left: everything else is black, and nothing shines"""
    n = Net('blank'); blank = n.end(n.node('ShaderNodeEmission', Color=(0., 0., 0.), Strength=0.)); n = Net('mirror'); mirror = n.end(n.node('ShaderNodeBsdfGlossy', Color=(1., 1., 1.), Roughness=.13))
    for o in bpy.data.objects:
        if o.type != 'MESH': continue
        for q in o.material_slots:
            if q.material and not q.material.name.startswith('map'): q.material = mirror if o.name.startswith('floor') else blank
    c = st.s.cycles; c.max_bounces = c.glossy_bounces = 1; c.diffuse_bounces = c.transmission_bounces = 0; c.use_denoising = c.use_adaptive_sampling = False; c.blur_glossy = 0


def main():
    a = argparse.ArgumentParser(); a.add_argument('src'); a.add_argument('team'); a.add_argument('coat', type=int); a.add_argument('out'); a.add_argument('--size', default='1920x1080'); a.add_argument('--spp', type=int, default=4); a.add_argument('--frames', default=None); a.add_argument('--fps', type=int, default=30); a.add_argument('--mode', choices=['black', 'white', 'map']); a.add_argument('--seconds', type=float, default=0); a = a.parse_args()
    os.makedirs(a.out, exist_ok=True); st = Studio(a.src, a.team, a.coat, a.mode); flat = a.mode == 'map'; W, H = map(int, a.size.split('x')); st.quality(W, H, a.spp); s = st.s; r = s.render; r.use_motion_blur = True; r.motion_blur_shutter = .35; r.fps = a.fps; im = r.image_settings; im.file_format = 'OPEN_EXR'; im.color_depth = '16'; im.exr_codec = 'DWAA'; im.color_mode = 'RGB'
    if flat: atlas(st); im.color_depth = '32'; im.exr_codec = 'ZIP'
    lo, hi, by = (list(map(int, (a.frames or f'0:{round(LONG * a.fps)}:1').split(':'))) + [1])[:3]; t0 = time.time(); did = 0
    for f in range(lo, hi, by):
        name = f'{a.out}/{f:04d}'
        if os.path.exists(name + '.json'): continue
        t = f / a.fps; k = shot(t)
        # keys on both sides of the frame are all the blur needs; they follow the shot over its end, so a cut never smears
        for o in (st.car.root, *st.car.wheels): o.animation_data_clear()
        if 'c' in st.cams: st.cams['c'].animation_data_clear()
        for d in (-1, 0, 1):
            q = t + d / a.fps; pose(st, q); st.camera(**view(st, q, k)); c = st.cams['c']
            for o in (st.car.root, *st.car.wheels): o.keyframe_insert('location', frame=f + 1 + d); o.keyframe_insert('rotation_euler', frame=f + 1 + d)
            c.keyframe_insert('location', frame=f + 1 + d); c.keyframe_insert('rotation_quaternion', frame=f + 1 + d)
        pose(st, t); st.camera(**view(st, t, k)); light(st, t, k); s.cycles.seed = f
        info = notes(st, t, k)
        if flat:
            # one sample to a picture: a place in the livery cannot be averaged, only its colour can
            st.dim(); c = s.cycles; c.samples = a.spp; c.use_sample_subset = True; c.sample_subset_length = 1; U = []
            for i in range(a.spp): c.sample_offset = i; s.update_tag(); s.frame_set(f + 1); r.filepath = name + '.exr'; bpy.ops.render.render(write_still=True); U.append(raw(name + '.exr'))
            os.remove(name + '.exr'); U = np.stack(U); w = U[..., 2]; on = w > 1e-3; W_ = np.maximum(w, 1e-3)[..., None]; np.savez_compressed(name + '.npz', uv=np.where(on[..., None], np.clip(U[..., :2] / W_, 0, 1) * 65535, 0).astype(np.uint16), w=(np.clip(w, 0, 1) * 255).round().astype(np.uint8))
        else: s.cycles.samples = a.spp + (1 if k in ('nose', 'flank', 'lamps') else 0); s.frame_set(f + 1); r.filepath = name + '.exr'; bpy.ops.render.render(write_still=True)
        json.dump(info, open(name + '.json', 'w')); did += 1
        if did % 10 == 1: print(f, k, f'{(time.time() - t0) / did:.1f} s a frame', flush=True)
        if a.seconds and time.time() - t0 > a.seconds: break


if __name__ == '__main__': main()
