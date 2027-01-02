"""Lays photographed leaves, needles and blades together to the sprays the trees are hung with. usage: tiles.py <data dir> [tile ...]
Reads what fetch.py has brought, writes <data dir>/tiles/<name>.png (RGBA, straight alpha). A crown in the game is a few dozen cards; one leaf per card would
look like confetti, so each card carries a whole spray: twigs grow from back to front, the back ones in the shade of the others."""
import os, sys
import cv2, numpy as np

D = sys.argv[1]; OUT = f'{D}/tiles'; os.makedirs(OUT, exist_ok=True)
SS = 2           # drawn at twice the size it is kept in
N = 504          # a square spray in the big atlas
cache = {}

def load(a, d='Diffuse', al='Alpha'):
    if (a, d) in cache: return cache[a, d]
    c = cv2.imread(f'{D}/{a}-{d}.jpg').astype(np.float32) / 255; m = cv2.imread(f'{D}/{a}-{al}.png', cv2.IMREAD_GRAYSCALE).astype(np.float32) / 255
    if m.shape != c.shape[:2]: m = cv2.resize(m, c.shape[1::-1], interpolation=cv2.INTER_AREA)
    cache[a, d] = (c ** 2.2, m); return cache[a, d]   # linear light

def cut(a, box, up=0.0, maps=('Diffuse', 'Alpha'), clean=5):
    """one leaf out of a sheet; box in thousandths of it; `up` = degrees to turn it so that its stem points down. The sheets have slivers of colour between the leaves: opened away, biggest piece kept"""
    c, m = load(a, *maps); h, w = m.shape; x0, y0, x1, y1 = [int(v * w / 1000) for v in box]; c, m = c[y0:y1, x0:x1].copy(), m[y0:y1, x0:x1].copy()
    if clean is not None:
        o = (m > .5).astype(np.uint8)
        if clean: o = cv2.morphologyEx(o, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (clean, clean)))
        n, lab, st, _ = cv2.connectedComponentsWithStats(o); big = 1 + int(np.argmax(st[1:, 4])) if n > 1 else 0
        m *= cv2.dilate((lab == big).astype(np.uint8), np.ones((3, 3), np.uint8))
    # colour of the leaf under the edge, so that nothing dark shines through when it is made smaller
    f = cv2.GaussianBlur(c * m[..., None], (0, 0), 6) / (cv2.GaussianBlur(m, (0, 0), 6)[..., None] + 1e-4); c = np.where(m[..., None] > .9, c, f)
    if up:
        H, W = m.shape; s = int(np.hypot(H, W)) + 2; M = cv2.getRotationMatrix2D((W / 2, H / 2), up, 1); M[:, 2] += [s / 2 - W / 2, s / 2 - H / 2]
        c, m = cv2.warpAffine(c, M, (s, s), borderMode=cv2.BORDER_REPLICATE), cv2.warpAffine(m, M, (s, s))
    ys, xs = np.where(m > .4); c, m = c[ys.min():ys.max() + 1, xs.min():xs.max() + 1], m[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    return c.astype(np.float32), m.astype(np.float32)

class Sprite:
    """a leaf at many sizes; (0, 1) is the foot of its stem"""
    def __init__(s, cm, foot=(.5, 1.0)):
        s.lv = [cm]; s.foot = foot
        while min(s.lv[-1][1].shape) > 12: c, m = s.lv[-1]; z = (max(1, m.shape[1] // 2), max(1, m.shape[0] // 2)); s.lv.append((cv2.resize(c, z, interpolation=cv2.INTER_AREA), cv2.resize(m, z, interpolation=cv2.INTER_AREA)))

class Tile:
    def __init__(s, w, h, seed):
        s.w, s.h = w * SS, h * SS; s.c = np.zeros((s.h, s.w, 3), np.float32); s.a = np.zeros((s.h, s.w), np.float32); s.r = np.random.default_rng(seed)
    def put(s, sp, x, y, ang, size, squash=1.0, gain=(1, 1, 1), flip=False):
        """foot of the stem at x y, pointing `ang` radians clockwise from straight up, `size` long"""
        l = 0
        while l + 1 < len(sp.lv) and sp.lv[l][1].shape[0] > size * 1.6: l += 1
        c, m = sp.lv[l]; H, W = m.shape; k = size / H; kx = k * squash * (-1 if flip else 1); ca, sa = np.cos(ang), np.sin(ang)
        A = np.array([[ca * kx, -sa * k], [sa * kx, ca * k]]); f = np.array([sp.foot[0] * W, sp.foot[1] * H]); t = np.array([x, y]) - A @ f
        q = (A @ np.array([[0, W, 0, W], [0, 0, H, H]])).T + t; x0, y0 = np.floor(q.min(0)).astype(int) - 1; x1, y1 = np.ceil(q.max(0)).astype(int) + 2
        x0, y0, x1, y1 = max(0, x0), max(0, y0), min(s.w, x1), min(s.h, y1)
        if x1 <= x0 or y1 <= y0: return
        M = np.hstack([A, (t - [x0, y0])[:, None]]); z = (x1 - x0, y1 - y0)
        al = cv2.warpAffine(m, M, z); co = cv2.warpAffine(c, M, z, borderMode=cv2.BORDER_REPLICATE) * np.asarray(gain, np.float32)[::-1]
        d, a = s.c[y0:y1, x0:x1], s.a[y0:y1, x0:x1]; d += (co - d) * np.where(a > 0, al / np.maximum(al + a * (1 - al), 1e-4), 1)[..., None] * (al > 0)[..., None]; a += (1 - a) * al
    def stem(s, pts, w0, w1, col):
        col = np.asarray(col, np.float32)[::-1]; n = len(pts) - 1
        for i in range(n):
            x0, y0 = pts[i]; x1, y1 = pts[i + 1]; w = max(1, w0 + (w1 - w0) * i / n); lo = np.floor(np.minimum(pts[i], pts[i + 1]) - w - 2).astype(int).clip(0); hi = np.ceil(np.maximum(pts[i], pts[i + 1]) + w + 2).astype(int); hi = np.minimum(hi, [s.w, s.h])
            if (hi <= lo).any(): continue
            m = np.zeros((hi[1] - lo[1], hi[0] - lo[0]), np.uint8); cv2.line(m, (int((x0 - lo[0]) * 16), int((y0 - lo[1]) * 16)), (int((x1 - lo[0]) * 16), int((y1 - lo[1]) * 16)), 255, int(round(w)), cv2.LINE_AA, 4); al = m.astype(np.float32) / 255
            d, a = s.c[lo[1]:hi[1], lo[0]:hi[0]], s.a[lo[1]:hi[1], lo[0]:hi[0]]; d += (col - d) * np.where(a > 0, al / np.maximum(al + a * (1 - al), 1e-4), 1)[..., None] * (al > 0)[..., None]; a += (1 - a) * al
    def save(s, name, mean=None):
        """`mean`: the average colour a crown of this kind has in daylight, linear; the photographs differ in exposure"""
        a = cv2.resize(s.a, (s.w // SS, s.h // SS), interpolation=cv2.INTER_AREA); c = cv2.resize(s.c * s.a[..., None], (s.w // SS, s.h // SS), interpolation=cv2.INTER_AREA) / np.maximum(a, 1e-4)[..., None]
        if mean is not None:
            now = (c * a[..., None]).sum((0, 1)) / a.sum(); c = c * (np.asarray(mean, np.float32)[::-1] / now)
        f, w = c * a[..., None], a.copy()          # run the colour out under the empty parts
        for k in (2, 4, 8, 16, 32, 64): f2, w2 = cv2.GaussianBlur(c * a[..., None], (0, 0), k), cv2.GaussianBlur(a, (0, 0), k); hole = w < .02; f[hole], w[hole] = f2[hole], w2[hole]
        c = np.where(a[..., None] > .5, c, f / np.maximum(w, 1e-5)[..., None]); rgb = np.clip(c, 0, 1) ** (1 / 2.2)
        cv2.imwrite(f'{OUT}/{name}.png', np.dstack([rgb * 255, a * 255]).round().astype(np.uint8)); print(name, a.shape, 'cover %.2f' % a.mean())

SHEET = lambda a, boxes, **k: [Sprite(cut(a, b, *([u] if u is not None else []), **k)) for *b, u in boxes]
fir = lambda: SHEET('fir_tree_01', [(190, 45, 430, 315, 0), (655, 40, 945, 370, 0), (305, 400, 645, 780, 0), (635, 445, 955, 835, 0)], maps=('twig_diff', 'twig_alpha'), clean=0)
pine = lambda: SHEET('pine_tree_01', [(20, 35, 215, 440, 0), (665, 335, 945, 520, -68)], maps=('twig_diff', 'twig_alpha'), clean=0)
oak = lambda: SHEET('shrub_01', [(435, 15, 690, 350, 0), (740, 125, 885, 340, 0), (210, 405, 480, 785, 0), (710, 390, 930, 800, 0)])
heart = lambda: SHEET('shrub_03', [(270, 120, 515, 350, 0), (415, 380, 590, 575, 0), (475, 600, 755, 950, 0), (25, 305, 315, 640, 0)])
lance = lambda: SHEET('shrub_02', [(170, 295, 310, 835, 0), (515, 325, 620, 840, 0), (675, 405, 790, 820, 0), (810, 350, 940, 820, 0)])
spoon = lambda: SHEET('shrub_04', [(130, 95, 220, 320, 0), (230, 640, 325, 915, 0), (375, 695, 470, 925, 0), (550, 680, 640, 890, 0)])
oval = lambda: SHEET('searsia_lucida', [(40, 70, 195, 215, 130), (265, 145, 445, 250, 75), (20, 205, 155, 385, 150), (495, 25, 595, 205, 15)])
feather = lambda: SHEET('jacaranda_tree', [(150, 10, 1000, 470, 97), (265, 580, 1000, 1000, -85)], maps=('leaves_diff', 'leaves_alpha'), clean=0)
twigs = lambda: SHEET('searsia_lucida', [(5, 365, 205, 885, 0), (270, 490, 480, 960, 0)], clean=0)
clumps = lambda: SHEET('grass_medium_01', [(195, 750, 472, 876, 0), (590, 755, 775, 850, 0), (30, 870, 175, 972, 0), (240, 885, 495, 975, 0), (580, 870, 780, 984, 0)], clean=0)
blade = lambda: SHEET('grass_bermuda_01', [(920, 580, 938, 850, 0), (945, 580, 962, 850, 0)], clean=0)

def crown(name, seed, leaves, mean, size=40, count=250, per=8, ragged=.16, droop=.25, spread=.9, reach=(2.2, 3.6), stem=(.05, .04, .025), hue=.10, shade=.34, curl=(.45, 1.0)):
    """a round spray: twigs pointing outward and a little down, leaves in turn on both sides"""
    t = Tile(N, N, seed); r = t.r; R = t.w * .50; ph = r.uniform(0, 6.28, 4)
    for q in range(count):
        d = q / count; a = r.uniform(0, 6.283); edge = 1 - ragged * (.5 + .5 * np.sin(a * 3 + ph[0]) * np.cos(a * 5 + ph[1])) - ragged * .5 * r.random(); rad = R * edge * r.random() ** .46 * (1 - .10 * d)
        L = size * r.uniform(*reach); out = np.array([np.cos(a), np.sin(a)]); foot = np.array([t.w / 2, t.h / 2]) + out * max(rad - L * .92, 0); ang = np.arctan2(out[0], -out[1]) + r.normal(0, spread * .5)
        up = 1 - (foot[1] / t.h); g = (shade + (1.12 - shade) * d ** .8) * (.80 + .36 * up) * r.uniform(.86, 1.14); p = foot; pts = [p.copy()]; n = per + r.integers(-2, 3)
        for k in range(n):
            ang += droop * .10 * np.sin(np.pi - ang) + r.normal(0, .10); p = p + np.array([np.sin(ang), -np.cos(ang)]) * L / n; pts.append(p.copy())
        t.stem(pts, 3.2, 1.2, np.array(stem) * g)
        for k in range(n + 1):
            side = -1 if k % 2 else 1; la = ang + side * r.uniform(.5, 1.25) if k < n else ang; h = r.normal(0, hue)
            t.put(leaves[r.integers(len(leaves))], *pts[min(k, n)], la + r.normal(0, .15), size * r.uniform(.72, 1.15), r.uniform(*curl), g * r.uniform(.78, 1.2) * np.array([1 + h, 1, 1 - h * .5]), r.random() < .5)
    t.save(name, mean)

def bough(name, seed, mean, w=N, h=N, count=330, size=170):
    """a bough of fir seen from outside: it comes from the trunk at the top edge, hangs down and outward, and ends in single twigs"""
    t = Tile(w, h, seed); r = t.r; f = fir()
    for q in range(count):
        d = q / count; v = r.random() ** .75; half = .15 + .33 * np.sin(min(1, v * 1.15) * 2.2); u = .5 + r.uniform(-1, 1) * half; top = v * .80
        if top > .80 - abs(u - .5) * .62 + r.normal(0, .05): top *= .7
        ang = np.pi + (u - .5) * -1.7 + r.normal(0, .28); g = (.30 + .85 * d ** .9) * (.62 + .55 * v) * r.uniform(.85, 1.15)
        t.put(f[r.integers(len(f))], u * t.w, top * t.h, ang, size * r.uniform(.75, 1.2) * (t.h / (N * SS)), r.uniform(.6, 1), np.array([1, 1, 1]) * g, r.random() < .5)
    t.save(name, mean)

def dense(name, seed, mean, count=900, size=150, lean=.35):
    """a closed wall of short upright twigs: cypress, Japanese cedar"""
    t = Tile(N, N, seed); r = t.r; f = fir()
    for q in range(count):
        d = q / count; u, v = r.random(), 1 - d * .86 + r.normal(0, .03); g = (.42 + .5 * r.random()) * (.85 + .3 * (1 - v))
        t.put(f[r.integers(len(f))], u * t.w, min(v, 1.02) * t.h + 20, r.normal(0, lean), size * r.uniform(.7, 1.2), r.uniform(.5, .9), np.ones(3) * g, r.random() < .5)
    x = np.arange(t.w); cut = t.h * (.80 + .07 * np.sin(x / 61 + seed) + .05 * np.sin(x / 23) + np.repeat(r.uniform(-.06, .06, t.w // 14 + 1), 14)[:t.w]); t.a *= (np.arange(t.h)[:, None] < cut)   # ragged below: it lies over the next row like a shingle
    t.save(name, mean)

def needles(name, seed, mean, count=260, size=170):
    """the crown of a pine: tufts of long needles that stand up at the ends of the branches"""
    t = Tile(N, N, seed); r = t.r; p = pine(); R = t.w * .46
    for q in range(count):
        d = q / count; a = r.uniform(0, 6.283); rad = R * np.sqrt(r.random()) * (.82 + .18 * np.sin(a * 5 + seed)); x, y = t.w / 2 + np.cos(a) * rad, t.h / 2 + np.sin(a) * rad * .92; ang = np.cos(a) * .9 * rad / R + r.normal(0, .35); L = size * r.uniform(.7, 1.1)
        g = (.34 + .8 * d ** .8) * (.78 + .4 * (1 - y / t.h)) * r.uniform(.85, 1.15); t.put(p[r.integers(len(p))], x, min(t.h - 4, y + L * .45), ang, L, r.uniform(.8, 1.1), np.ones(3) * g, r.random() < .5)
    t.save(name, mean)

def strands(name, seed, mean, leaves, count=64, size=46):
    """willow: whips that hang from the top edge and end at different heights"""
    t = Tile(N, N, seed); r = t.r
    for q in range(count):
        d = q / count; x = ((q * .618) % 1) * t.w; L = t.h * (.45 + .53 * r.random() ** .7); g = .42 + .72 * d; y, ang = -10., 0.; pts = []
        while y < L: pts.append((x, y)); ang = ang * .8 + r.normal(0, .05); x += np.sin(ang) * 16; y += 16
        if len(pts) > 2: t.stem(pts, 3, 1, np.array([.10, .10, .03]) * g)
        for k, (px, py) in enumerate(pts):
            for side in (-1, 1): t.put(leaves[r.integers(len(leaves))], px, py, np.pi + side * r.uniform(.2, .75), size * r.uniform(.7, 1.1) * (1 - .35 * py / t.h), r.uniform(.45, .8), np.array([1, 1, 1]) * g * r.uniform(.8, 1.2), r.random() < .5)
    t.save(name, mean)

def frond(name, seed, mean, w=720, h=240, n=92):
    """a palm leaf lying on its side, foot at the left"""
    t = Tile(w, h, seed); r = t.r; b = blade()
    for back in (1, 0):
        for k in range(n):
            q = .03 + .95 * (k / n); L = t.h * .56 * np.sin(min(1, q * 2.6 + .30) * 1.57) * (1 - q * q * .55) * r.uniform(.9, 1.08); x = q * t.w * .97; y = t.h / 2 + 16 * np.sin(q * 3.14) * 0
            for side in (-1, 1): t.put(b[r.integers(2)], x, y, 1.57 + side * (1.12 - q * .55 + r.normal(0, .06) + back * .16), L * 1.12, 1.9 * r.uniform(.8, 1.15), np.ones(3) * (.55 if back else 1) * r.uniform(.8, 1.2))
    t.stem([(0, t.h / 2), (t.w * .5, t.h / 2), (t.w * .97, t.h / 2)], 13, 4, (.20, .17, .07)); t.save(name, mean)

def blossom(name, seed, mean):
    """cherry: bunches of five-petalled flowers so close that they hide the twigs"""
    t = Tile(N, N, seed); r = t.r; y, x = np.mgrid[0:96, 0:96] / 47.5 - 1; rad, an = np.hypot(x, y), np.arctan2(y, x); pet = .60 + .36 * np.abs(np.cos(an * 2.5)) ** .6; m = np.clip((pet - rad) * 14, 0, 1); c = np.ones((96, 96, 3)) * [.86, .80, .97]; c *= (.66 + .40 * rad)[..., None] * (.86 + .14 * np.abs(np.cos(an * 2.5)))[..., None]; c[rad < .17] = [.30, .30, .75]
    fl = Sprite((c.astype(np.float32), m.astype(np.float32)), (.5, .5)); R = t.w * .47; bare = twigs()
    for q in range(7): t.put(bare[q % 2], t.w / 2, t.h * .55, q * .9 + .4, t.w * .40, 1, np.ones(3) * .25)
    for q in range(560):
        d = q / 560; a = r.uniform(0, 6.283); k = R * np.sqrt(r.random()) * (.86 + .14 * np.sin(a * 4 + 1)); cx, cy = t.w / 2 + np.cos(a) * k, t.h / 2 + np.sin(a) * k; g = (.46 + .6 * d ** .7) * (.84 + .28 * (1 - cy / t.h))
        for j in range(11): t.put(fl, cx + r.normal(0, 15), cy + r.normal(0, 13), r.uniform(0, 6), r.uniform(17, 26), r.uniform(.5, 1), np.array([1, r.uniform(.9, 1), r.uniform(.95, 1)]) * g * r.uniform(.84, 1.14))
    t.save(name, mean)

def tuft(name, seed, mean, dry=.25, w=720, h=420):
    """grass of the verge: thin blades that rise together and bend over, drawn, not photographed: a tussock cut out of a picture is a bush at this size; no dense middle, or it looks like a shrub"""
    r = np.random.default_rng(seed); k = 3; W, H = w * k, h * k; C, M = np.zeros((H, W, 3), np.float32), np.zeros((H, W), np.float32); root = [(.5 + r.normal(0, .12), r.uniform(.75, 1.1)) for _ in range(9)]
    n = 170
    for q in range(n):
        x0, big = root[r.integers(len(root))]; x0 = (x0 + r.normal(0, .035)) * W; d = q / n; L = H * big * r.beta(3.2, 2.0) * (1.02 - .18 * d); lean = (x0 / W - .5) * 1.3 + r.normal(0, .30); bend = np.sign(lean + r.normal(0, .2)) * r.gamma(2.2, .28)
        t = np.linspace(0, 1, 26); a = lean * .55 + bend * t ** 1.7; x = x0 + np.cumsum(np.sin(a)) * L / 26; y = H - np.cumsum(np.cos(a)) * L / 26 + 4; wd = r.uniform(2.6, 5.0) * k * .5 * (1 - t ** 2.4) * (.75 + .5 * t ** .5)
        nx, ny = np.cos(a), np.sin(a); L_, R_ = np.stack([x - nx * wd, y - ny * wd], 1), np.stack([x + nx * wd, y + ny * wd], 1); old = r.random() < dry; g = (.34 + .78 * d) * r.uniform(.75, 1.25); col = np.array([.46, 1.0, 1.05] if not old else [.62, 1.0, 1.28])
        for i in range(25):
            poly = np.stack([L_[i], R_[i], R_[i + 1], L_[i + 1]]); c = col * g * (.42 + .78 * t[i] ** .7) * (1 + .18 * np.sin(i * 1.7 + q)); half = poly.copy(); half[1], half[2] = (L_[i] + R_[i]) / 2, (L_[i + 1] + R_[i + 1]) / 2
            for f, e in ((poly, 1.0), (half, .78)): z = np.round(f * 8).astype(np.int32); cv2.fillConvexPoly(C, z, (c * e).tolist(), cv2.LINE_8, 3); cv2.fillConvexPoly(M, z, 1.0, cv2.LINE_8, 3)
    m = cv2.resize(M, (w, h), interpolation=cv2.INTER_AREA); c = cv2.resize(C, (w, h), interpolation=cv2.INTER_AREA) / np.maximum(m, 1e-3)[..., None]; f = cv2.GaussianBlur(c * m[..., None], (0, 0), 6) / (cv2.GaussianBlur(m, (0, 0), 6)[..., None] + 1e-4); c = np.where(m[..., None] > .05, c, f)
    c *= np.asarray(mean, np.float32)[::-1] / ((c * m[..., None]).sum((0, 1)) / m.sum()); cv2.imwrite(f'{OUT}/{name}.png', (np.dstack([np.clip(c, 0, 1) ** (1 / 2.2), m]) * 255).round().astype(np.uint8)); print(name, 'covers %.2f' % m.mean())

def bark(name, src, mean, rot=False, w=224, h=336, size=.42, contrast=1.0, lum=0.0):
    """a strip of bark that closes round the trunk and runs on upward when it is mirrored"""
    c = (cv2.imread(f'{D}/{src}.jpg').astype(np.float32) / 255) ** 2.2
    if rot: c = np.rot90(c).copy()
    H, W = c.shape[:2]; cw = int(W * size); ch = min(H, int(cw * h / w)); x0, y0 = (W - cw) // 2, (H - ch) // 2; c = c[y0:y0 + ch, x0:x0 + cw]
    c = cv2.resize(c, (w, h), interpolation=cv2.INTER_AREA); n = w // 6; e = np.linspace(0, 1, n)[None, :, None]; c[:, :n] = c[:, :n] * e + c[:, ::-1][:, :n] * (1 - e)   # left edge fades into the mirrored right one
    c /= cv2.GaussianBlur(c, (0, 0), 60) / c.mean((0, 1)); l = c.mean(2, keepdims=True); c = l.mean() + (c - l.mean()) * contrast if contrast != 1 else c; c = c * (1 - lum) + l * lum
    c = np.clip(c * (np.asarray(mean, np.float32)[::-1] / c.mean((0, 1))), 0, 1) ** (1 / 2.2); cv2.imwrite(f'{OUT}/{name}.png', np.dstack([c * 255, np.full((h, w), 255)]).round().astype(np.uint8)); print(name)

def birch(name):
    """no photograph of a birch at hand: the relief of another smooth bark, bleached, with the dark scars across"""
    bark(name, 'bark_platanus-Diffuse', (.42, .40, .36), contrast=.35, lum=.8); p = f'{OUT}/{name}.png'; i = cv2.imread(p, cv2.IMREAD_UNCHANGED).astype(np.float32); r = np.random.default_rng(5)
    for _ in range(46): x, y, w = r.uniform(0, 224), r.uniform(0, 336), r.uniform(6, 46) * r.random(); m = np.zeros(i.shape[:2], np.float32); [cv2.ellipse(m, (int(x + o), int(y)), (int(w) + 2, int(r.uniform(1, 4)) + 1), 0, 0, 360, 1., -1, cv2.LINE_AA) for o in (-224, 0, 224)]; i[..., :3] *= (1 - .78 * cv2.GaussianBlur(m, (0, 0), .8))[..., None]
    cv2.imwrite(p, i.round().astype(np.uint8))

GREEN = (.070, .098, .030)
MAKE = {
    'fir-a': lambda: bough('fir-a', 1, (.066, .086, .036)), 'fir-b': lambda: bough('fir-b', 2, (.060, .080, .034)),
    'oak-a': lambda: crown('oak-a', 3, oak(), (.112, .146, .042)), 'oak-b': lambda: crown('oak-b', 4, oak(), (.128, .158, .046), count=215),
    'birch-a': lambda: crown('birch-a', 5, heart(), (.160, .182, .052), size=30, count=300, droop=1.1, ragged=.26), 'birch-b': lambda: crown('birch-b', 6, heart(), (.172, .190, .054), size=30, count=250, droop=1.1, ragged=.34),
    'olive-a': lambda: crown('olive-a', 7, spoon(), (.150, .166, .092), size=34, count=300, per=9, hue=.05), 'olive-b': lambda: crown('olive-b', 8, spoon() + lance(), (.142, .160, .084), size=36, count=270, per=9, hue=.05),
    'evergreen': lambda: crown('evergreen', 9, oval(), (.088, .118, .040), size=40, count=270), 'ash': lambda: crown('ash', 10, feather(), (.124, .152, .050), size=170, count=250, per=3, curl=(.5, .85), spread=.7, reach=(.5, .9)),
    'gum': lambda: crown('gum', 11, lance(), (.130, .142, .076), size=66, count=260, per=7, droop=1.5, ragged=.3, curl=(.6, 1), reach=(1.6, 2.4), hue=.06), 'bamboo': lambda: crown('bamboo', 12, lance(), (.190, .212, .058), size=72, count=250, per=6, droop=1.4, ragged=.3, curl=(.5, .8), reach=(1.5, 2.2), hue=.05),
    'pine-a': lambda: needles('pine-a', 13, (.076, .098, .038)), 'pine-b': lambda: needles('pine-b', 14, (.086, .108, .040), count=215), 'cedar': lambda: dense('cedar', 15, (.072, .090, .040)), 'cypress': lambda: dense('cypress', 16, (.062, .078, .036), count=1300, size=110, lean=.2),
    'willow': lambda: strands('willow', 17, (.160, .184, .058), lance()), 'frond': lambda: frond('frond', 18, (.124, .146, .052)), 'frond-dry': lambda: frond('frond-dry', 19, (.150, .152, .066)), 'blossom-a': lambda: blossom('blossom-a', 20, (.60, .42, .47)), 'blossom-b': lambda: blossom('blossom-b', 21, (.64, .48, .52)),
    'tuft': lambda: tuft('tuft', 22, (.190, .215, .075)), 'tuft-dry': lambda: tuft('tuft-dry', 23, (.36, .30, .17), dry=.85),
    'bark-oak': lambda: bark('bark-oak', 'jolcham_oak_bark_01-Diffuse', (.125, .104, .080), lum=.55, contrast=.7), 'bark-pine': lambda: bark('bark-pine', 'pine_bark-Diffuse', (.150, .098, .066)), 'bark-fir': lambda: bark('bark-fir', 'bark_brown_02-Diffuse', (.105, .090, .072), lum=.6),
    'bark-plane': lambda: bark('bark-plane', 'bark_platanus-Diffuse', (.200, .185, .150)), 'bark-cedar': lambda: bark('bark-cedar', 'japanese_cedar_bark-Diffuse', (.135, .088, .062)), 'bark-cherry': lambda: bark('bark-cherry', 'sakura_bark-Diffuse', (.110, .084, .072)),
    'bark-palm': lambda: bark('bark-palm', 'palm_tree_bark-Diffuse', (.210, .180, .145), size=.6), 'bark-gum': lambda: bark('bark-gum', 'bark_bluegum-Diffuse', (.260, .225, .185)), 'bark-grey': lambda: bark('bark-grey', 'tree_bark_03-Diffuse', (.170, .158, .130), lum=.6), 'bark-birch': lambda: birch('bark-birch'),
}
if __name__ == '__main__':
    if sys.argv[2:]:
        for n in sys.argv[2:]: MAKE[n]()
    else:  # all of them, four at a time
        import subprocess
        names = list(MAKE); jobs = [subprocess.Popen([sys.executable, __file__, D, *names[k::4]]) for k in range(4)]
        if any([j.wait() for j in jobs]): raise SystemExit(1)
