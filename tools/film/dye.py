"""Puts a paint on light that is already there. Paint answers light in a straight line: picture = black + colour x (white - black), so two films of a finish
make the film of every colour in it.
   python dye.py <black frames> <white frames> <mask frames> <ink frames> <out>"""
import glob, os, shutil, sys
import cv2
import numpy as np
import OpenEXR
from develop import read


def colour(ink, mask):
    """what colour the paint has that is seen here, straight or in the floor; the floor is rough, its samples are few: smoothed there"""
    thin = np.clip(1 - mask.max(2, keepdims=True) * 4, 0, 1); u = ink.shape[1] / 1920
    soft = cv2.GaussianBlur(ink, (0, 0), 7 * u) / np.maximum(cv2.GaussianBlur(mask, (0, 0), 7 * u), 1e-5); return np.clip(np.where(mask > 1e-4, ink / np.maximum(mask, 1e-4), soft) * (1 - thin) + soft * thin, 0, 1)
def dye(black, white, mask, ink): return np.maximum(black + colour(ink, mask) * (white - black), 0)


if __name__ == '__main__':
    K, W, M, I, O = sys.argv[1:6]; os.makedirs(O, exist_ok=True)
    for f in sorted(glob.glob(I + '/*.exr')):
        n = os.path.basename(f); im = dye(*(read(f'{d}/{n}') for d in (K, W, M, I))); OpenEXR.File({'compression': OpenEXR.DWAA_COMPRESSION, 'type': OpenEXR.scanlineimage}, {'RGB': im[..., ::-1].astype(np.float16)}).write(f'{O}/{n}'); shutil.copy(f[:-4] + '.json', f'{O}/{n[:-4]}.json')
