"""
Clear-sky Copernicus Sentinel-2 views of the valley, late summer and leafless spring, cut out and laid on a web-mercator grid.
From them build.py tells spruce (green all year) from beech and birch, and meadow from gravel, tarmac and felled ground.
  python -I sentinel.py out.npz        (open data on AWS: sentinel-cogs; needs numpy, rasterio)
"""
import os, sys
import numpy as np
os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif', GDAL_HTTP_TIMEOUT='30')
import rasterio
from rasterio.transform import from_bounds
from rasterio.vrt import WarpedVRT

ROOT = 'https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/31/U/GR'
SUMMER = ['2024/8/S2B_31UGR_20240829_0_L2A', '2025/8/S2A_31UGR_20250811_1_L2A']
SPRING = ['2025/3/S2C_31UGR_20250302_0_L2A', '2025/3/S2B_31UGR_20250327_0_L2A']
LON, LAT = 5.9714, 50.4372
r = 6378137.0; x, y = np.radians(LON) * r, np.log(np.tan(np.pi / 4 + np.radians(LAT) / 2)) * r; k = 1 / np.cos(np.radians(LAT)); half = 2100 * k; N = 840
b = (x - half, y - half, x + half, y + half)

def cut(scene, band):
    with rasterio.open(f'{ROOT}/{scene}/{band}.tif') as d, WarpedVRT(d, crs='EPSG:3857', transform=from_bounds(*b, N, N), width=N, height=N, resampling=rasterio.enums.Resampling.bilinear) as v:
        a = v.read(1).astype(np.float32); return (a - 1000 * (a.min() >= 1000)) / 1e4      # newer processing adds a fixed offset

out = {f'{when}_{band}': np.stack([cut(s, band) for s in scenes]).mean(0).astype(np.float32) for when, scenes in (('summer', SUMMER), ('spring', SPRING)) for band in ('B02', 'B03', 'B04', 'B08')}
np.savez_compressed(sys.argv[1], bounds=np.array(b), **out)
print({k: (round(float(v.mean()), 3), round(float(v.min()), 3)) for k, v in out.items()})
