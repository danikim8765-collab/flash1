"""Clouds from photographed skies. usage: sky.py <data dir> <out dir>
Sky colour, time of day and weather stay the game's own (engine/looks.ts); from the photograph come only the clouds: where they are and how the light falls on
them, as two grey pictures one below the other. Across: once round the horizon, the sun at SUN. Up: 0 to 90 degrees, more rows near the horizon, where one looks."""
import os, sys
import cv2, numpy as np
from PIL import Image
D, OUT = sys.argv[1:3]; W, H, SUN = 3072, 576, .6
SKIES = {'sky-fair': ('kloofendal_48d_partly_cloudy_puresky', 1), 'sky-broken': ('sunflowers_puresky', .45)}     # and how much to believe of what is next to the sun, where glare looks like cloud

def pct(a, q, wx, wy):
    """a percentile in a window around every place, once round"""
    k = 8; s = cv2.resize(a, (W // k, H // k), interpolation=cv2.INTER_AREA); wx, wy = wx // k, wy // k; p = np.pad(np.pad(s, ((0, 0), (wx, wx)), mode='wrap'), ((wy, wy), (0, 0)), mode='edge'); o = np.zeros_like(s)
    for y in range(s.shape[0]): 
        v = np.lib.stride_tricks.sliding_window_view(p[y:y + 2 * wy + 1], (2 * wy + 1, 2 * wx + 1))[0, :, ::2, ::4]; o[y] = np.percentile(v.reshape(v.shape[0], -1), q, axis=1)[:s.shape[1]]
    o = cv2.GaussianBlur(np.pad(o, ((0, 0), (20, 20)), mode='wrap'), (0, 0), 5)[:, 20:-20]; return cv2.resize(o, (W, H), interpolation=cv2.INTER_CUBIC)

for name, (src, trust) in SKIES.items():
    i = cv2.imread(f'{D}/{src}-hdri.hdr', cv2.IMREAD_UNCHANGED).astype(np.float32); h, w = i.shape[:2]; i = i[:h // 2]; l = i @ np.float32([.07, .72, .21]); sy, sx = np.unravel_index(cv2.GaussianBlur(l, (0, 0), 4).argmax(), l.shape)
    t = (np.arange(H) + .5) / H; el = ((t * (96 ** .5 - 6 ** .5) + 6 ** .5) ** 2 - 6)[::-1]          # top row = overhead
    mx, my = np.meshgrid(((np.arange(W) + .5) / W - SUN) * w + sx, (90 - el) / 180 * h - .5); i = cv2.remap(i, (mx % w).astype(np.float32), my.astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    b, g, r = [cv2.GaussianBlur(i[..., k], (0, 0), .7) for k in range(3)]; l = .07 * b + .72 * g + .21 * r
    blue = np.clip((b - r) / (b + 1e-6), 0, 1); clear = pct(blue, 93, 420, 72); a = 1 - blue / np.maximum(clear, .04)     # how much of the blue is covered
    sun = np.hypot((mx - sx) / w * 360 * np.cos(np.radians(el))[:, None], el[:, None] - (90 - sy / h * 180)); near = np.clip((sun - 7) / 16, 0, 1)
    a = np.clip((a - .10) / .62, 0, 1); a = a * a * (3 - 2 * a) * (trust + (1 - trust) * near)
    top, low = pct(np.log(l + 1e-4), 96, 260, 60), pct(np.log(l + 1e-4), 20, 260, 60); light = np.clip((np.log(l + 1e-4) - low) / np.maximum(top - low, .35), 0, 1)
    back = np.clip((sun - 12) / 40, 0, 1); full = cv2.morphologyEx(np.pad(a, ((0, 0), (80, 80)), mode='wrap'), cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (121, 61)))[:, 80:-80]; a = a + (cv2.GaussianBlur(full, (0, 0), 3) * .92 - a).clip(0) * (1 - back) * (trust == 1)
    light = light * (.55 + .45 * back) + .45 * (1 - back)     # with the sun behind it a cloud is dark in the middle; here it would look like a ring
    light = np.where(a > .05, light, cv2.GaussianBlur(light, (0, 0), 6)); Image.fromarray((np.vstack([light, a]) * 255).round().astype(np.uint8)).convert('RGB').save(f'{OUT}/{name}.webp', quality=62, method=6)
    print(name, 'sun up', round(90 - sy / h * 180), 'cover %.2f' % a.mean(), os.path.getsize(f'{OUT}/{name}.webp') // 1024, 'KB')
