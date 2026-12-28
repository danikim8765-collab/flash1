"""Terrain Tiles (AWS open data, terrarium png) -> npz: python -I dem.py out z lon0 lat0 lon1 lat1"""
import sys, math, io, urllib.request, concurrent.futures as cf
import numpy as np
from PIL import Image
out,z=sys.argv[1],int(sys.argv[2]); a0,b0,a1,b1=map(float,sys.argv[3:7]); N=2**z
X=lambda lon:(lon+180)/360*N; Y=lambda lat:(1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*N
x0,x1,y0,y1=int(X(a0)),int(X(a1)),int(Y(b1)),int(Y(b0)); src=set()
def one(t):
    x,y=t; r=urllib.request.urlopen(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',timeout=40); src.add(r.headers.get('x-amz-meta-x-imagico-sources') or str({k:v for k,v in r.headers.items() if 'meta' in k.lower()}))
    a=np.asarray(Image.open(io.BytesIO(r.read())).convert('RGB')).astype(np.float64); return x,y,a[...,0]*256+a[...,1]+a[...,2]/256-32768
H=np.zeros(((y1-y0+1)*256,(x1-x0+1)*256),np.float32)
with cf.ThreadPoolExecutor(24) as ex:
    for x,y,h in ex.map(one,[(x,y) for x in range(x0,x1+1) for y in range(y0,y1+1)]): H[(y-y0)*256:(y-y0+1)*256,(x-x0)*256:(x-x0+1)*256]=h
np.savez_compressed(out,H=H,z=z,S=256,x0=x0,y0=y0); print(H.shape,H.min(),H.max(),list(src)[:6])
