"""Ground and walls from photographs. usage: ground.py <data dir> <out dir>
The game tints its surfaces itself (every circuit has its own grass and concrete), so a photograph gives three grey pictures of 2 x 2 m: how much lighter or
darker than the mean (half = the mean), how much warmer (ground) or rougher (walls), and the height. They lie below each other in one file per group."""
import os, sys
import cv2, numpy as np
D, OUT = sys.argv[1:3]; N = 512; os.makedirs(OUT, exist_ok=True)

def grey(f):
    i = cv2.imread(f'{D}/{f}', cv2.IMREAD_UNCHANGED); i = i if i.ndim == 2 else i[..., 1]; return cv2.resize(i, (N, N), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
def wrapblur(a, s): k = int(s * 3); return cv2.GaussianBlur(np.pad(a, k, mode='wrap'), (0, 0), s)[k:-k, k:-k]
def sheet(name, layers):
    out = []
    for asset, second, flat, gain, tiles, lumpy in layers:
        c = (cv2.imread(f'{D}/{asset}-Diffuse.jpg').astype(np.float32) / 255) ** 2.2; c = cv2.resize(c, (N, N), interpolation=cv2.INTER_AREA); l = c @ np.float32([.07, .72, .21]); h = grey(f'{asset}-Displacement.jpg' if os.path.exists(f'{D}/{asset}-Displacement.jpg') else f'{asset}-Displacement.png')
        l = l / (wrapblur(l, 70) * flat + l.mean() * (1 - flat)); b, g, r = c[..., 0], c[..., 1], c[..., 2]     # no dark corner that comes back every two metres
        if second == 'green': w = (r - g) / (r + g); w = .5 + (w - wrapblur(w, 60)) * 1.5
        elif second == 'warm': w = (r - b) / (r + b); w = .5 + (w - w.mean()) * 1.5
        else: w = grey(f'{asset}-Rough.jpg' if os.path.exists(f'{D}/{asset}-Rough.jpg') else f'{asset}-Rough.png'); w = .5 * w / w.mean()
        h = h * (1 - lumpy) + lumpy * np.clip(l / 2, 0, 1); h = h - wrapblur(h, 90); h = .5 + h * (.2 / h.std()) * .8
        l = .5 * (1 + (l / l.mean() - 1) * gain)
        for a in (l, w, h):
            if tiles > 1: a = np.tile(cv2.resize(a, (N // tiles, N // tiles), interpolation=cv2.INTER_AREA), (tiles, tiles))
            out.append(np.clip(a, 0, 1))
        print(asset, 'contrast %.2f' % l.std())
    from PIL import Image
    Image.fromarray((np.vstack(out) * 255).round().astype(np.uint8)).convert('RGB').save(f'{OUT}/{name}.webp', quality=66, method=6); print(name, os.path.getsize(f'{OUT}/{name}.webp') // 1024, 'KB')

sheet('ground', [('leafy_grass', 'green', .85, .9, 1, .5), ('gravel_floor_02', 'warm', .9, 1.0, 1, .3), ('dense_sand', 'warm', .6, 1.0, 1, .2)])
sheet('walls', [('red_brick_03', 'rough', .7, .8, 2, 0), ('concrete_wall_008', 'rough', .2, 3.0, 1, .1), ('corrugated_iron_02', 'rough', .4, 1.5, 1, 0)])
