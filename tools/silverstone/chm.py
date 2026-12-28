"""Canopy height round the circuit (Meta / WRI, AWS open data) -> npz: python -I chm.py out.npz"""
import sys, math
import numpy as np, rasterio
from rasterio.windows import from_bounds
R=6378137.0
def merc(lon,lat): return math.radians(lon)*R, math.log(math.tan(math.pi/4+math.radians(lat)/2))*R
b=(*merc(-1.0555,52.0505),*merc(-0.9785,52.0935)); W=H=0; parts=[]
for q in ('031313110','031313112'):
    f='/vsicurl/https://dataforgood-fb-data.s3.amazonaws.com/forests/v1/alsgedi_global_v6_float/chm/%s.tif'%q
    with rasterio.open(f) as d:
        y1=min(b[3],d.bounds.top); y0=max(b[1],d.bounds.bottom); w=from_bounds(b[0],y0,b[2],y1,d.transform)
        w=w.round_offsets().round_lengths(); a=d.read(1,window=w).astype(np.float32); a[~np.isfinite(a)]=0; t=d.window_bounds(w); print(q,a.shape,t,a.min(),a.max()); a[a<0]=0; parts.append((a,t))
A=np.vstack([parts[0][0],parts[1][0]]); t=(parts[0][1][0],parts[1][1][1],parts[0][1][2],parts[0][1][3])
h,w=A.shape; A=A[:h//2*2,:w//2*2].reshape(h//2,2,w//2,2).max((1,3)); print(A.shape,(A>3).mean()); np.savez_compressed(sys.argv[1],A=A,b=np.array(t))
