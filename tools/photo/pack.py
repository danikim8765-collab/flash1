"""Writes the finished sprays as the WebP files the game loads. usage: pack.py <data dir> <out dir>"""
import glob, os, sys
from PIL import Image
src, out = sys.argv[1:3]; os.makedirs(out, exist_ok=True); total = 0
for f in sorted(glob.glob(f'{src}/tiles/*.png')):
    i = Image.open(f); n = os.path.basename(f)[:-4]; o = f'{out}/{n}.webp'
    (i.convert('RGB') if n.startswith('bark') else i).save(o, quality=76, method=6, alpha_quality=70); total += os.path.getsize(o); print(n, i.size, os.path.getsize(o) // 1024, 'KB')
print(total // 1024, 'KB')
