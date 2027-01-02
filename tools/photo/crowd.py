"""The people in the stands. usage: crowd.py <out dir> [--sheet n]
Nobody real: every figure is a small body made of round shapes, dressed, posed and lit here. 64 people with two poses each (watching, cheering), 64 x 128 pixels.
Shirts and the second colour (cap, scarf, stripe) stay white in the picture; a second picture says where they are, and the game gives them the colours of its teams."""
import os, sys, multiprocessing as mp
import numpy as np
from PIL import Image
W, H, SS, COLS, N = 64, 128, 3, 32, 64
V = lambda *a: np.array(a, np.float32)
SKIN = [(.78, .55, .42), (.70, .46, .32), (.58, .36, .23), (.40, .23, .14), (.20, .11, .07), (.83, .61, .49), (.66, .42, .28), (.74, .51, .38)]
HAIR = [(.020, .016, .014), (.05, .03, .02), (.11, .06, .03), (.30, .19, .08), (.018, .018, .022), (.35, .34, .33), (.16, .06, .03), (.03, .02, .015)]
LEGS = [(.05, .08, .16), (.03, .04, .07), (.12, .17, .27), (.32, .27, .19), (.035, .035, .04), (.20, .19, .17), (.07, .11, .20), (.45, .42, .36)]

def smin(a, b, k): h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b + (a - b) * h - k * h * (1 - h)
def cap(p, a, b, ra, rb):
    ab = b - a; t = np.clip(((p - a) @ ab) / (ab @ ab), 0, 1); return np.linalg.norm(p - a - t[..., None] * ab, axis=-1) - (ra + (rb - ra) * t)
def ell(p, c, r): q = (p - c) / r; k = np.linalg.norm(q, axis=-1); return (k - 1) * min(r)
def box(p, c, b, r=.004): q = np.abs(p - c) - b; return np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0) - r

def person(i, up):
    """a list of (what it is, distance to it) as functions of a place in the body's own space: x to its left, y up (1 = tall as it stands), z where it looks"""
    r = np.random.default_rng(100 + i); wom = i % 2 == 1; wide = r.uniform(.86, 1.12) * (.92 if wom else 1.02); belly = max(0, r.normal(.0, .5)) * (1.0 if not wom else .5); top = ['tee', 'tee', 'polo', 'hood', 'jacket', 'tee', 'vest'][r.integers(7)]; low_ = ['jeans', 'jeans', 'shorts', 'trousers', 'shorts' if not wom else 'skirt'][r.integers(5)]
    hair = ['long', 'bob', 'tail', 'long', 'bun'][r.integers(5)] if wom else ['short', 'short', 'crop', 'short', 'bald'][r.integers(5)]; hat = ['', '', 'cap', 'cap', 'bucket', ''][r.integers(6)]; glasses = r.random() < .45; beard = not wom and r.random() < .4
    if i == 11: top, low_, hat, glasses = 'jacket', 'trousers', 'cap', False
    yaw = r.normal(0, .42) + (r.choice([-1, 1]) * .5 if r.random() < .3 else 0); tilt = r.normal(0, .06); sway = r.normal(0, .012); s = V(.102 * wide * (.92 if wom else 1.05), 0, 0); sh = V(sway, .800, 0)
    L, R = sh + s, sh - s; kind = r.integers(7); down = [[V(.045, -.16, -.01), V(-.005, -.15, .05)]] * 2
    if not up:
        if kind == 1: down = [[V(.10, -.13, -.03), V(-.085, -.10, .05)]] * 2                                     # hands on the hips
        elif kind == 2: down = [[V(.035, -.15, .05), V(-.15, .01, .06)], [V(.035, -.14, .05), V(-.14, .05, .075)]]     # arms folded
        elif kind == 3: down = [[V(.03, -.14, .05), V(-.07, .09, .10)]] * 2                                     # a phone held up to film
        elif kind == 4: down = [[V(.045, -.16, -.01), V(-.005, -.15, .05)], [V(.03, -.15, .03), V(-.03, .05, .13)]]   # a cup in one hand
        elif kind == 5: down = [[V(.03, -.13, .07), V(-.10, .06, .07)]] * 2                                     # clapping
        elif kind == 6: down = [[V(.045, -.16, -.01), V(-.005, -.15, .05)], [V(.06, -.08, .11), V(-.11, .13, -.01)]]   # shading the eyes
    else:
        kind = [0, 1, 2, 0, 3, 4, 1][r.integers(7)]
        if kind == 0: down = [[V(.09 + r.normal(0, .02), .11, .02), V(.0, .145, .02)], [V(.09 + r.normal(0, .02), .11, .02), V(.02, .145, .02)]]
        elif kind == 1: down = [[V(.045, -.16, .0), V(-.005, -.15, .06)], [V(.07, .13, .02), V(-.01, .15, .03)]]
        elif kind == 2: down = [[V(.10, .08, .03), V(-.05, .14, .02)]] * 2                                      # a scarf or a banner between the hands
        elif kind == 3: down = [[V(.05, .03, .12), V(-.085, .13, .05)]] * 2                                     # filming over the heads
        else: down = [[V(.07, .05, .10), V(-.13, .12, .03)]] * 2                                                # clapping high
    arms = []
    for (a, f), o, q in ((down[0], L, 1), (down[1], R, -1)): m = V(q, 1, 1); e = o + a * m; arms.append((o, e, e + f * m))
    hc = sh + V(tilt * .3, .128, .012); g = .001 if top in ('tee', 'polo', 'vest') else .007; hip = V(sway * .3, .50, 0); st = r.uniform(.045, .07); seed = r.uniform(0, 9, 4); hands = [a[2] + (a[2] - a[1]) / np.linalg.norm(a[2] - a[1]) * .018 for a in arms]
    def skin(p):
        d = smin(ell(p, hc, (.044, .060, .052)), ell(p, hc + V(0, -.030, .010), (.034, .034, .038)), .02); d = smin(d, cap(p, sh + V(0, .0, -.008), hc + V(0, -.03, -.01), .030, .027), .015); d = smin(d, ell(p, hc + V(0, -.008, .052), (.008, .013, .011)), .008)
        for (o, e, w), h in zip(arms, hands): d = np.minimum(d, smin(cap(p, o + (e - o) * .4, e, .029, .025), smin(cap(p, e, w, .025, .017), ell(p, h, (.018, .022, .018)), .012), .012))
        if low_ in ('shorts', 'skirt'):
            for q in (1, -1): d = np.minimum(d, smin(cap(p, V(q * st, .30, 0), V(q * st * 1.05, .18, -.008), .036, .036), cap(p, V(q * st * 1.05, .20, -.008), V(q * st * 1.1, .05, 0), .034, .020), .02))
        return d
    def shirt(p):
        f = .0014 * np.sin(72 * (p[..., 1] + .6 * np.abs(p[..., 0])) + 4 * np.sin(17 * p[..., 0] + seed[0]) + seed[1]) * np.clip(1.5 - np.abs(p[..., 1] - .60) * 7, .3, 1) + .0015 * np.sin(58 * p[..., 0] + 31 * p[..., 1] + 4 * np.sin(13 * p[..., 1] + seed[2]))
        c = V(1, 1, 1); d = ell(p, V(sway, .715, 0), (.098 * wide, .125, .062 + .010 * wom)); d = smin(d, ell(p, V(sway * .6, .60, .010 + .016 * belly), ((.080 + .020 * belly) * wide, .11, .056 + .026 * belly)), .05); d = smin(d, cap(p, L + V(-.02, -.012, 0), R + V(.02, -.012, 0), .033, .033), .03)
        if wom: d = smin(d, smin(ell(p, V(.045 + sway, .725, .050), (.038, .038, .034)), ell(p, V(-.045 + sway, .725, .050), (.038, .038, .034)), .02), .02)
        d = smin(d, ell(p, V(sway * .3, .525, 0), ((.089 + .01 * belly) * wide, .060, .060)), .04)
        long = {'tee': .62, 'polo': .66, 'vest': 0, 'hood': 1, 'jacket': 1}[top]
        for o, e, w in arms:
            if long == 1: d = smin(d, smin(cap(p, o, e, .034, .030), cap(p, e, e + (w - e) * .92, .029, .023), .012), .014)
            elif long: d = smin(d, cap(p, o, o + (e - o) * long, .033, .036), .014)
        if top in ('hood', 'jacket'): d = smin(d, cap(p, sh + V(.035, .028, -.022), sh + V(-.035, .028, -.022), .030, .030), .02)
        return d - g - f
    def legs(p):
        f = .0019 * np.sin(60 * p[..., 1] + 4 * np.sin(20 * p[..., 0] + seed[3])); d = ell(p, hip + V(0, -.005, -.004), (.088 * wide, .065, .066 + .006 * wom))
        if low_ == 'skirt': k = np.clip((.52 - p[..., 1]) / .2, 0, 1); rr = np.hypot(p[..., 0] / 1.25, p[..., 2]); return np.maximum(rr - (.062 + .035 * k), np.abs(p[..., 1] - .41) - .115) * .8 - f
        for q in (1, -1):
            kn, an = V(q * st * 1.03, .285, .004), V(q * st * 1.1, .05, -.004)
            if low_ == 'shorts': d = smin(d, cap(p, V(q * .046, .47, 0), kn + V(0, .01, 0), .058, .052), .02)
            else: d = smin(d, smin(cap(p, V(q * .046, .47, 0), kn, .055, .040), cap(p, kn, an, .040, .031), .015), .02)
        return d - f
    def shoes(p): return np.minimum(*[smin(ell(p, V(q * st * 1.12, .020, .020), (.026, .022, .052)), ell(p, V(q * st * 1.1, .030, -.006), (.024, .030, .028)), .01) for q in (1, -1)])
    def locks(p):
        q = p - hc; face = np.maximum(-(q[..., 2] - .020 - .35 * np.maximum(0, q[..., 1] - .012)), 0); shell = ell(p, hc + V(0, .008, -.006), (.049, .060, .056)); cut = np.maximum(q[..., 2] - .018 - np.maximum(0, q[..., 1] - .024) * 1.6, -.045 - q[..., 1] + (0 if hair != 'crop' else .03)); d = np.maximum(shell, cut)
        if hair == 'bald': d = np.maximum(ell(p, hc + V(0, -.004, -.006), (.046, .052, .055)), np.maximum(q[..., 2] - .004, q[..., 1] - .012))
        if hair == 'long': d = smin(d, smin(cap(p, hc + V(.030, .0, -.026), sh + V(.050, -.045, -.020 if i % 4 else .03), .026, .018), cap(p, hc + V(-.030, .0, -.026), sh + V(-.050, -.045, -.020 if i % 4 else .03), .026, .018), .03), .02); d = smin(d, cap(p, hc + V(0, 0, -.035), sh + V(0, -.05, -.06), .035, .030), .02)
        if hair == 'bob': d = smin(d, np.maximum(ell(p, hc + V(0, -.018, -.012), (.060, .062, .056)), np.maximum(q[..., 2] - .012, -.070 - q[..., 1])), .01)
        if hair == 'tail': d = smin(d, cap(p, hc + V(0, .03, -.06), hc + V(.012, -.085, -.085), .020, .010), .01)
        if hair == 'bun': d = smin(d, ell(p, hc + V(0, .060, -.035), (.024, .022, .024)), .008)
        if beard: d = np.minimum(d, np.maximum(ell(p, hc + V(0, -.030, .010), (.0375, .037, .0415)), q[..., 1] + .026))
        return d
    def hatd(p):
        q = p - hc
        if hat == 'cap': return np.minimum(np.maximum(ell(p, hc + V(0, .014, -.004), (.053, .056, .060)), -(q[..., 1] - .018)), np.maximum(ell(p, hc + V(0, .020, .058), (.046, .010, .046)), -(q[..., 2] - .02)))
        if hat == 'bucket': k = np.clip((.045 - q[..., 1]) / .04, 0, 1); return np.maximum(np.hypot(q[..., 0], q[..., 2] + .004) - (.050 + .026 * k * k), np.abs(q[..., 1] - .038) - .030) * .7 - .003
        return np.full(p.shape[:-1], 9., np.float32)
    parts = [('skin', skin), ('shirt', shirt), ('legs', legs), ('shoes', shoes), ('hair', locks)]
    if hat: parts.append(('accent', hatd))
    if glasses: parts.append(('black', lambda p: np.minimum(ell(p, hc + V(.018, .010, .047), (.017, .012, .010)), ell(p, hc + V(-.018, .010, .047), (.017, .012, .010)))))
    if (not up and kind == 3) or (up and kind == 3): parts.append(('black', lambda p: box(p, (hands[0] + hands[1]) / 2 + V(0, .022, 0), V(.040, .020, .003))))
    if not up and kind == 4: parts.append(('white', lambda p: cap(p, hands[1] + V(0, -.005, .01), hands[1] + V(0, .050, .01), .017, .021)))
    if up and kind == 2:
        a, b = hands; drop = .075 if i % 3 else .045
        def cloth(p): m = (a + b) / 2; q = p - m; return box(np.stack([q[..., 0], q[..., 1] + drop * .55 + .010 * np.cos(q[..., 0] * 12), q[..., 2] - .008 * np.sin(30 * q[..., 0])], -1), V(0, 0, 0), V(abs(a[0] - b[0]) / 2 + .03, drop * .62, .003)) * .8
        parts.append(('accent', cloth))
    if up and kind == 1 and i % 3 == 0:
        h = hands[1]
        def flag(p): q = p - h; return box(np.stack([q[..., 0] - .07, q[..., 1] - .008 - .012 * np.sin(q[..., 0] * 40), q[..., 2] - .014 * np.sin(45 * q[..., 0])], -1), V(0, 0, 0), V(.068, .046, .002)) * .7
        parts += [('accent', flag), ('white', lambda p: cap(p, h + V(0, -.07, 0), h + V(0, .055, 0), .004, .004))]
    if i % 5 == 2 and top != 'hood': parts.append(('accent', lambda p: np.minimum(cap(p, sh + V(.028, .024, .030), V(.010, .62, .078 + .02 * belly), .006, .005), cap(p, sh + V(-.028, .024, .030), V(-.004, .62, .078 + .02 * belly), .006, .005))))   # a lanyard
    return parts, dict(yaw=yaw, skin=SKIN[(i * 5 + i // 8) % 8], hair=HAIR[(i * 3 + i // 7) % 8], legs=LEGS[(i * 3 + 1 + i // 8) % 8], top=top, hc=hc, stripe=i % 4, hands=hands, seed=seed, face=not glasses, lip=wom, white=i == 11)

def render(job):
    i, up = job; parts, o = person(i, up); w, h = W * SS, H * SS; c, s = np.cos(o['yaw']), np.sin(o['yaw']); SC = .56 / .5     # one card is this much taller than the body: room for raised arms
    X, Y = np.meshgrid(((np.arange(w) + .5) / w - .5) * .5 * 1.16, (1 - (np.arange(h) + .5) / h) * 1.16 - .004); M = np.array([[c, 0, -s], [0, 1, 0], [s, 0, c]], np.float32); tip = .10; ct, st = np.cos(tip), np.sin(tip)
    o0 = np.stack([X, Y * 1.0 + .6 * st, np.full_like(X, .6)], -1).astype(np.float32); ray = V(0, -st, -ct); pos = o0 @ M.T; ray = M @ ray; dist = np.zeros((h, w), np.float32); hit = np.zeros((h, w), bool); live = np.ones((h, w), bool)
    def field(p): return np.stack([f(p) for _, f in parts], 0)
    for _ in range(46):
        q = pos[live] + dist[live][..., None] * ray; d = field(q).min(0); dist[live] += d * .85; k = np.flatnonzero(live); hit.flat[k[d < .0012]] = True; live.flat[k[(d < .0012) | (dist[live] > 1.25)]] = False
        if not live.any(): break
    rgb, mask = np.zeros((h, w, 3), np.float32), np.zeros((h, w, 2), np.float32)
    if hit.any():
        q = pos[hit] + dist[hit][..., None] * ray; f0 = field(q); mat = f0.argmin(0); d0 = f0.min(0); e = .0025; n = np.stack([field(q + e * V(*a)).min(0) - d0 for a in ((1, 0, 0), (0, 1, 0), (0, 0, 1))], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True) + 1e-9
        ao = np.ones(len(q), np.float32)
        for t in (.02, .05, .10): ao -= np.clip(t - field(q + n * t).min(0), 0, t) / t * .24
        nw = n @ M; key = V(-.45, .70, .55); key /= np.linalg.norm(key); dif = np.clip(nw @ key, 0, 1); sh = np.ones(len(q), np.float32)
        for t in (.02, .045, .08, .13, .2): sh = np.minimum(sh, np.clip(.35 + field(q + n * .004 + (M @ key) * t).min(0) / t * 2.2, 0, 1))
        light = (.34 + .24 * nw[:, 1] + .10 * nw[:, 2]) * np.clip(ao, .15, 1) + .78 * dif * sh; col = np.zeros((len(q), 3), np.float32); m2 = np.zeros((len(q), 2), np.float32)
        for k, (name, _) in enumerate(parts):
            on = mat == k; p = q[on]
            if not on.any(): continue
            if name == 'skin':
                a = np.tile(V(*o['skin']), (on.sum(), 1)); u = p - o['hc']; fr = u[:, 2] > .02; eye = fr & (np.abs(np.abs(u[:, 0]) - .018) < .009) & (np.abs(u[:, 1] - .010) < .0050); a[eye & o['face']] *= .22; brow = fr & (np.abs(np.abs(u[:, 0]) - .018) < .012) & (np.abs(u[:, 1] - .021) < .003); a[brow] *= .5
                mouth = fr & (np.abs(u[:, 0]) < .013) & (np.abs(u[:, 1] + .030) < .0035); a[mouth] *= V(.75, .35, .35) if o['lip'] else V(.6, .45, .42); ck = fr & (np.abs(u[:, 1] + .012) < .016); a[ck] *= V(1.05, .95, .93)
            elif name == 'shirt':
                a = np.full((len(p), 3), .80, np.float32); m2[on, 0] = 1; z = o['stripe']; band = np.zeros(len(p), bool)
                if z == 0: band = np.abs(p[:, 1] - .70) < .022
                elif z == 1: band = (np.abs(p[:, 0]) < .050) & (np.abs(p[:, 1] - .715) < .020) & (p[:, 2] > 0) & ((np.floor(p[:, 0] * 130) % 3) > 0)
                elif z == 2: band = (np.abs(p[:, 0]) > .100) & (p[:, 1] > .5)
                if o['top'] in ('jacket', 'hood') : a[(np.abs(p[:, 0]) < .0035) & (p[:, 2] > 0)] *= .35
                if not o['white']: m2[on, 1] = np.where(band, 1, 0); m2[on, 0] = np.where(band, 0, 1)
            elif name == 'accent': a = np.full((len(p), 3), .80, np.float32); m2[on, 1] = 1
            else: a = np.tile(V(*{'legs': (.7, .7, .7) if o['white'] else o['legs'], 'shoes': (.55, .55, .55) if i % 3 == 0 else (.05, .05, .055), 'hair': o['hair'], 'black': (.012, .012, .015), 'white': (.8, .8, .8)}[name]), (len(p), 1))
            col[on] = a
        glint = np.clip(nw @ (lambda v: v / np.linalg.norm(v))(key + V(0, 0, 1)), 0, 1) ** 24 * np.array([{'black': .5, 'hair': .10, 'skin': .05}.get(n_, 0) for n_, _ in parts], np.float32)[mat] * sh
        rgb[hit] = col * light[:, None] + glint[:, None]; mask[hit] = m2
    def less(a): return a.reshape(H, SS, W, SS, -1).mean((1, 3))
    al = less(hit.astype(np.float32)[..., None]); c_ = less(rgb) / np.maximum(al, 1e-3); m_ = less(mask) / np.maximum(al, 1e-3); return i, up, np.clip(c_, 0, 1) ** (1 / 2.2), al, np.clip(m_, 0, 1)

if __name__ == '__main__':
    out = sys.argv[1]; n = int(sys.argv[sys.argv.index('--sheet') + 1]) if '--sheet' in sys.argv else N; sheet = np.zeros((H * 4, W * COLS, 4), np.float32); masks = np.zeros((H * 4, W * COLS, 3), np.float32)
    with mp.Pool(mp.cpu_count()) as pool:
        for i, up, c, a, m in pool.imap_unordered(render, [(i, u) for i in range(n) for u in (0, 1)]):
            y, x = (3 - (i // COLS) * 2 - up) * H, (i % COLS) * W; sheet[y:y + H, x:x + W] = np.dstack([c, a]); masks[y:y + H, x:x + W] = np.dstack([m, np.zeros((H, W))])
    Image.fromarray((sheet * 255).round().astype(np.uint8)).save(f'{out}/crowd.webp', quality=82, method=6, alpha_quality=80); Image.fromarray((masks * 255).round().astype(np.uint8)).save(f'{out}/crowd-dye.webp', quality=70, method=6)
    print([os.path.getsize(f'{out}/{f}.webp') // 1024 for f in ('crowd', 'crowd-dye')], 'KB')
