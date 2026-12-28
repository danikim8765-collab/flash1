"""Canopy height round the circuit (Meta / WRI, AWS open data) -> npz: python -I chm.py out.npz"""
import sys, math
import numpy as np, rasterio
from rasterio.windows import from_bounds
R=6378137.0
def merc(lon,lat): return math.radians(lon)*R, math.log(math.tan(math.pi/4+math.radians(lat)/2))*R
b=(*merc(136.505,34.822),*merc(136.561,34.864))
with rasterio.open('/vsicurl/https://dataforgood-fb-data.s3.amazonaws.com/forests/v1/alsgedi_global_v6_float/chm/133002032.tif') as d:
    w=from_bounds(*b,d.transform).round_offsets().round_lengths(); A=d.read(1,window=w).astype(np.float32); t=d.window_bounds(w); print(A.shape,t,d.res)
A[~np.isfinite(A)]=0; A[A<0]=0; h,w=A.shape; k=2; A=A[:h//k*k,:w//k*k].reshape(h//k,k,w//k,k).max((1,3)); print(A.shape,(A>3).mean(),A.max()); np.savez_compressed(sys.argv[1],A=A,b=np.array(t))
