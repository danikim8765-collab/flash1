"""Makes the picture out of the light: glow, haze, smoke, the stars on chrome, the curve of the film.
   python develop.py <frames of film.py> <film.mp4> [--fps 30] [--still folder]   (still: PNGs instead of a film)"""
import argparse, glob, json, math, os, subprocess
from concurrent.futures import ThreadPoolExecutor
import cv2
import numpy as np
import OpenEXR
cv2.setNumThreads(1)
GO, LONG = 8.15, 10.0


def ease(a, b, x): x = min(1, max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x)
def rnd(*k): return np.random.default_rng([int(abs(x) * 1000) for x in k])


def read(path):
    """blue first, like everything cv2 does"""
    c = OpenEXR.File(path).channels(); return np.nan_to_num(np.clip(next(iter(c.values())).pixels[..., ::-1].astype(np.float32), 0, 300))
def blur(im, s):
    """a wide gauss, done on a smaller picture"""
    h, w = im.shape[:2]; k = max(1, int(s / 4)); q = cv2.resize(im, (max(2, w // k), max(2, h // k)), interpolation=cv2.INTER_AREA) if k > 1 else im; q = cv2.GaussianBlur(q, (0, 0), s / k); return cv2.resize(q, (w, h), interpolation=cv2.INTER_CUBIC) if k > 1 else q


def glow(im):
    u = im.shape[1] / 1920; l = im.max(2, keepdims=True); hot = im * np.clip((l - .9) / np.maximum(l, 1e-4), 0, 1); hot = hot / (1 + .05 * hot.max(2, keepdims=True)); out = im.copy()
    for s, k in ((5, .050), (18, .030), (60, .022), (190, .016)): out += np.maximum(blur(hot, s * u), 0) * k
    # the long thin line a bright lamp draws in a cinema lens
    h, w = im.shape[:2]; line = cv2.resize(np.maximum(hot - 2.5, 0), (w // 8, h), interpolation=cv2.INTER_AREA); line = cv2.GaussianBlur(line, (0, 0), 26 * u, sigmaY=1.2 * u); return out + cv2.resize(line, (w, h)) * np.float32([.010, .016, .030][::-1]) * 1.4


def rays(im, at, k):
    """light of the door in the dust of the hall"""
    h, w = im.shape[:2]; q = cv2.resize(im, (w // 4, h // 4), interpolation=cv2.INTER_AREA); l = q.max(2, keepdims=True); q = np.minimum(q * np.clip((l - 2.) / np.maximum(l, 1e-4), 0, 1), 6.); c = (at[0] * w / 4, at[1] * h / 4); acc = q.copy(); z = .82
    for i in range(6): M = np.float32([[z, 0, c[0] * (1 - z)], [0, z, c[1] * (1 - z)]]); M = cv2.invertAffineTransform(M); acc = .5 * acc + .5 * cv2.warpAffine(acc, M, (w // 4, h // 4), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP); z = z ** .5
    return im + np.maximum(cv2.resize(cv2.GaussianBlur(acc, (0, 0), 3 * w / 1920), (w, h), interpolation=cv2.INTER_CUBIC), 0) * k


def cloud():
    """a puff: noise of many sizes, seven of them"""
    out = []; n = 256; y, x = np.mgrid[0:n, 0:n].astype(np.float32) / n * 2 - 1
    for i in range(7):
        g = np.random.default_rng(i + 5); a = np.zeros((n, n), np.float32)
        for o in range(6): a += cv2.resize(g.random((3 * 2 ** o + 1,) * 2).astype(np.float32), (n, n), interpolation=cv2.INTER_CUBIC) * .55 ** o
        a = (a - a.mean()) / a.std(); out.append(np.clip(1.15 - np.hypot(x, y) * 1.25 + a * .22, 0, 1) ** 1.6)
    return out
CLOUD = cloud()


def smoke(im, info, t):
    """from the rear tyres, lit from behind by the door"""
    u = t - GO; h, w = im.shape[:2]
    if u <= 0 or not info.get('tyres'): return im
    dens = np.zeros((h // 2, w // 2), np.float32); C = CLOUD
    for side, tyre in enumerate(info['tyres']):
        for i in range(int(u * 46)):
            born = i / 46; age = u - born; g = rnd(side + 1, i + 1); r = g.random(6)
            # a puff stays where it was born, rises and spreads towards the camera
            x0, y0 = info['rail'][side * 5][:2]; d = 7.5 * born * born; k = min(1, d / 2.); x1, y1 = info['rail'][side * 5 + 1][:2]; x = x0 + (x1 - x0) * k; y = y0 + (y1 - y0) * k
            size = (.045 + .30 * age ** .75 * (.7 + .6 * r[0])) * (1 - .35 * k); x += (r[1] - .5) * .10 * (1 + age) + (-.10 if side == 0 else .10) * age * (1 if x0 < info['rail'][(1 - side) * 5][0] else -1) * (1 if side else -1); y -= age * (.05 + .10 * r[2])
            px = max(4, int(size * w / 2)); q = cv2.resize(C[int(r[3] * 6.99)], (px, px)); q = cv2.warpAffine(q, cv2.getRotationMatrix2D((px / 2, px / 2), r[4] * 360 + age * 40, 1), (px, px)); X, Y = int(x * w / 2 - px / 2), int((1 - y) * h / 2 - px / 2); a, b, c, e = max(0, X), max(0, Y), min(w // 2, X + px), min(h // 2, Y + px)
            if c > a and e > b: dens[b:e, a:c] += q[b - Y:e - Y, a - X:c - X] * .34 * math.exp(-age * .9)
    dens = cv2.resize(cv2.GaussianBlur(dens, (0, 0), 1.5 * w / 1920), (w, h), interpolation=cv2.INTER_LINEAR)[..., None]; a = 1 - np.exp(-dens); behind = blur(np.minimum(im, 6), 60 * w / 1920); return im * (1 - a) + (behind * .55 + np.float32([.30, .28, .26]) * .8) * a


def flame(im, info):
    """the first breath of the engine: a tongue of fire out of the pipe, blue at its root"""
    (x0, y0), (x1, y1), age = info['flame']; h, w = im.shape[:2]
    if age < 0 or age > .5: return im
    P = np.float32([x0 * w, (1 - y0) * h]); D = np.float32([x1 * w, (1 - y1) * h]) - P; L = float(np.hypot(*D)); D /= L; life = math.exp(-age * 7.) * (1.25 if age < .08 else 1.); n = int(age * 30); g = np.random.default_rng(n + 3); y, x = np.mgrid[0:h, 0:w].astype(np.float32); a = ((x - P[0]) * D[0] + (y - P[1]) * D[1]) / L; b = (-(x - P[0]) * D[1] + (y - P[1]) * D[0]) / L
    f = np.zeros((h, w), np.float32)
    for i in range(5): reach = (.35 + .75 * g.random()) * life ** .6; wave = (g.random() - .5) * .10 * a + .022 * np.sin(a * (14 + 8 * g.random()) + g.random() * 6); wide = (.050 + .16 * np.clip(a, 0, 1) * (1 - np.clip(a / reach, 0, 1)) + 1e-3); f += np.exp(-((b - wave) / wide) ** 2 * 2.2) * np.clip(1 - a / reach, 0, 1) ** .8 * (a > 0)
    f = cv2.GaussianBlur(f, (0, 0), 2.2 * w / 1920) * life ** .5; root = np.exp(-(a / .10) ** 2); return im + f[..., None] * np.float32([.10, .62, 2.6]) * 2.6 + ((f ** 2.2)[..., None] * np.float32([.55, 1.5, 2.2])) * .9 + (f * root)[..., None] * np.float32([2.2, .8, .3]) * .8


def stars(im, info):
    """chrome only: where the lamp passes an edge, a star. Cold and sharp on silver, warm and softer on gold"""
    h, w = im.shape[:2]; c = info['primary']; rgb = [int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)]; gold = rgb[0] - rgb[2] > .2; tint = np.float32([.30, .72, 1.] if gold else [1., .93, .86]); u = w / 1920; y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    for sx, sy, f in info['stars']:
        dx, dy = (x - sx * w) / u, (y - (1 - sy) * h) / u; L = (210 if gold else 250) * f ** .6; r = np.hypot(dx, dy); turn = .10 + .25 * (1 - f); ca, sa = math.cos(turn), math.sin(turn); p, q = dx * ca + dy * sa, -dx * sa + dy * ca; s = np.zeros_like(r)
        for a, b, k, l in ((p, q, 1., L), (q, p, 1., L * .8), ((p + q) * .7071, (p - q) * .7071, .45, L * .42), ((p - q) * .7071, (p + q) * .7071, .45, L * .42)): wide = 1.1 + 2.2 * np.maximum(0, 1 - np.abs(a) / l); s += k * np.exp(-(b / wide) ** 2) * np.maximum(0, 1 - np.abs(a) / l) ** 2.6
        im = im + (s * 7.)[..., None] * f * (tint * .6 + .4) + (np.exp(-(r / 7.) ** 2) * 16 * f)[..., None] + (np.exp(-r / (70. if gold else 48.)) * .42 * f)[..., None] * tint
    return im


A = np.float32([[.59719, .35458, .04823], [.07600, .90834, .01566], [.02840, .13383, .83777]]); B = np.float32([[1.60475, -.53108, -.07367], [-.10208, 1.10813, -.00605], [-.00327, -.07276, 1.07602]])
def curve(im):
    """the fitted ACES curve, a little lifted in the shadows so that the dark has shape"""
    v = im[..., ::-1] @ A.T; v = (v * (v + .0245786) - .000090537) / (v * (.983729 * v + .4329510) + .238081); v = np.clip(v @ B.T, 0, 1); return np.where(v <= .0031308, v * 12.92, 1.055 * np.maximum(v, 1e-8) ** (1 / 2.4) - .055)


def develop(path):
    info = json.load(open(path[:-4] + '.json')); t = info['t']; k = info['shot']; im = read(path); h, w = im.shape[:2]
    if k == 'away': im = smoke(rays(im, (.5, .56), .16), info, t)
    if info.get('flame'): im = flame(im, info)
    im = glow(im)
    if info['finish'] == 'chrome' and info['stars']: im = stars(im, info)
    y, x = np.mgrid[0:h, 0:w].astype(np.float32); r = np.hypot((x / w - .5) * 1.0, (y / h - .5) * .8); im *= (1 - .55 * np.clip((r - .22) / .45, 0, 1) ** 1.6)[..., None]
    white = ease(9.50, LONG - .04, t); im = im * (1.25 * ease(0, .3, t) * (1 + 2.5 * white)) + np.float32([1.05, 1.0, .95]) * 9 * white ** 2.2
    v = curve(im); l = v @ np.float32([.3, .6, .1]); v += (np.float32([-.006, .002, .010]) * ((1 - l) ** 6)[..., None]) * (l > .002)[..., None]
    g = np.random.default_rng(int(t * 1000)); v += ((g.random((h, w, 1), np.float32) + g.random((h, w, 1), np.float32) - 1) * (1.6 / 255)); return (np.clip(v, 0, 1) * 255 + .5).astype(np.uint8)


if __name__ == '__main__':
    a = argparse.ArgumentParser(); a.add_argument('src'); a.add_argument('out'); a.add_argument('--fps', type=int, default=30); a.add_argument('--still', action='store_true'); a.add_argument('--crf', default='17'); a = a.parse_args(); F = [f for f in sorted(glob.glob(a.src + '/*.exr')) if os.path.exists(f[:-4] + '.json')]
    with ThreadPoolExecutor(4) as P:
        if a.still:
            os.makedirs(a.out, exist_ok=True)
            for f, im in zip(F, P.map(develop, F)): cv2.imwrite(f'{a.out}/{os.path.basename(f)[:-4]}.png', im[..., ::-1])
        else:
            h, w = read(F[0]).shape[:2]; p = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{w}x{h}', '-r', str(a.fps), '-i', '-', '-c:v', 'libx264', '-preset', 'slow', '-crf', a.crf, '-pix_fmt', 'yuv420p', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-vf', 'scale=out_color_matrix=bt709', '-movflags', '+faststart', a.out], stdin=subprocess.PIPE)
            for n in range(0, len(F), 16):
                for im in P.map(develop, F[n:n + 16]): p.stdin.write(im.tobytes())
            p.stdin.close(); p.wait()
