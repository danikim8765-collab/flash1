"""Puts a livery on light that is already there. Paint answers light in a straight line: picture = black + colour x (white - black), so two films of a finish
(film.py --mode black, white) make the film of every livery in it. Which colour goes where is read from the map (--mode map): the place in the livery that each sample sees.
   python dye.py <black frames> <white frames> <map frames> <paint.png> <out>"""
import glob, json, os, sys
from concurrent.futures import ThreadPoolExecutor
import cv2
import numpy as np
import OpenEXR
from develop import read
cv2.setNumThreads(1)
CARBON = np.float32([.021, .0215, .023][::-1])


def livery(path):
    """linear light, blue first; where the livery is left black the car is bare carbon (car.py `weft`, its weave averaged)"""
    c = cv2.imread(path, cv2.IMREAD_COLOR).astype(np.float32) / 255; c = np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4).astype(np.float32); l = c @ np.float32([.1, .6, .3]); k = np.clip((.0070 - l) / (.0070 - .0048), 0, 1); k = (k * k * (3 - 2 * k))[..., None]
    return c * (1 - k) + k * .92 * (.25 * c + .75 * CARBON)
def colour(tex, m):
    """the mean colour of what each pixel sees, straight or in the floor; the floor is rough and its samples are few: smoothed there"""
    uv, w = m['uv'], m['w'].astype(np.float32) / 255; h, l = tex.shape[:2]; num, den = np.zeros((*w.shape[1:], 3), np.float32), np.zeros(w.shape[1:], np.float32)
    ys, xs = np.nonzero(w.max(0)); y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    for q, k in zip(uv[:, y0:y1, x0:x1], w[:, y0:y1, x0:x1]):
        num[y0:y1, x0:x1] += cv2.remap(tex, q[..., 0] * np.float32(l / 65535) - .5, (65535 - q[..., 1].astype(np.float32)) * np.float32(h / 65535) - .5, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE) * k[..., None]; den[y0:y1, x0:x1] += k
    n = len(w); u = den.shape[1] / 1920; thin = np.clip(1 - den / n * 4, 0, 1)[..., None]; soft = cv2.GaussianBlur(num, (0, 0), 7 * u) / np.maximum(cv2.GaussianBlur(den, (0, 0), 7 * u), 1e-4)[..., None]
    return np.where(den[..., None] > .01, num / np.maximum(den, .01)[..., None], soft) * (1 - thin) + soft * thin
def dye(black, white, tex, m): return np.maximum(black + colour(tex, m) * (white - black), 0)


if __name__ == '__main__':
    K, W, M, P, O = sys.argv[1:6]; os.makedirs(O, exist_ok=True); tex = livery(P); car = {k: v for k, v in json.load(open(P[:-4] + '.json')).items() if k in ('finish', 'primary')}
    def one(f):
        n = os.path.basename(f)[:-4]; im = dye(read(f'{K}/{n}.exr'), read(f'{W}/{n}.exr'), tex, np.load(f)); OpenEXR.File({'compression': OpenEXR.DWAA_COMPRESSION, 'type': OpenEXR.scanlineimage}, {'RGB': im[..., ::-1].astype(np.float16)}).write(f'{O}/{n}.exr'); json.dump({**json.load(open(f[:-4] + '.json')), **car}, open(f'{O}/{n}.json', 'w'))
    with ThreadPoolExecutor(4) as E: list(E.map(one, sorted(glob.glob(M + '/*.npz'))))
