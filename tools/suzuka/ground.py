"""ground.py <out.npz> <zoom>: bare-ground heights round Suzuka out of Mapterhorn (Source Cooperative on AWS), only the few tiles needed, by range requests"""
import sys, math, io, urllib.request, numpy as np
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
from pmtiles.reader import Reader
OUT, Z = sys.argv[1], int(sys.argv[2]); LON0, LON1, LAT0, LAT1 = 136.505, 136.561, 34.822, 34.864
X, Y = 56, 25
URL = f'https://s3.us-west-2.amazonaws.com/us-west-2.opendata.source.coop/mapterhorn/mapterhorn/' + (sys.argv[3] if len(sys.argv) > 3 else f'6-{X}-{Y}.pmtiles')
def get(o, n):
    for t in range(4):
        try: return urllib.request.urlopen(urllib.request.Request(URL, headers={'Range': f'bytes={o}-{o+n-1}', 'User-Agent': 'survey-script/1.0'}), timeout=60).read()
        except Exception as e: err = e
    raise err
r = Reader(get); h = r.header(); print({k: str(v) for k, v in h.items() if 'zoom' in k or 'type' in k}); print(str(r.metadata())[:600])
n = 2 ** Z; tx = lambda lon: int((lon + 180) / 360 * n); ty = lambda lat: int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)
x0, x1, y0, y1 = tx(LON0), tx(LON1), ty(LAT1), ty(LAT0); print(x0, x1, y0, y1)
def tile(p):
    b = r.get(Z, p[0], p[1])
    if b is None: return p, None
    a = np.asarray(Image.open(io.BytesIO(b)).convert('RGB')).astype(float); return p, a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
L = [(x, y) for y in range(y0, y1 + 1) for x in range(x0, x1 + 1)]
with ThreadPoolExecutor(6) as ex: T = dict(ex.map(tile, L))
S = next(v.shape[0] for v in T.values() if v is not None); H = np.full(((y1 - y0 + 1) * S, (x1 - x0 + 1) * S), np.nan)
for (x, y), a in T.items():
    if a is not None: H[(y - y0) * S:(y - y0 + 1) * S, (x - x0) * S:(x - x0 + 1) * S] = a
print(H.shape, 'missing', int(np.isnan(H).sum()), np.nanmin(H), np.nanmax(H)); np.savez_compressed(OUT, H=H.astype(np.float32), z=Z, x0=x0, y0=y0, S=S)
