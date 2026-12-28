"""Build Lagos Altos. See README for input files, units and licences."""
import base64
import json
from pathlib import Path
import sys

import numpy as np
from scipy.interpolate import CubicSpline, PchipInterpolator
from scipy.ndimage import gaussian_filter, gaussian_filter1d
from scipy.spatial import cKDTree

src, out = map(Path, sys.argv[1:3])
L, START = 4309, 60  # 71 laps less 305879 m
n = 1077
s = np.arange(n) * L / n
station = (s + START + 1000) % L - 1000  # timing line = 0


def smooth(a, sigma):
    return gaussian_filter1d(a, sigma, axis=0, mode='wrap')


def resample(p, count):
    loop = np.vstack([p, p[0]])
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(loop, axis=0), axis=1))]
    return CubicSpline(d, loop, bc_type='periodic')(np.arange(count) * d[-1] / count), d


# Centre between the edges, then fit a closed spline in metres (east, north).
data = np.loadtxt(src / 'SaoPaulo.csv', delimiter=',')
xy, right, left = data[:, :2], data[:, 2], data[:, 3]
t = np.roll(xy, -1, 0) - np.roll(xy, 1, 0)
normal = np.c_[-t[:, 1], t[:, 0]] / np.linalg.norm(t, axis=1)[:, None]
dense, raw = resample(xy + normal * ((left - right) / 2)[:, None], L)
# Suppress digitisation noise in the normals, especially inside the S.
centre, distance = resample(smooth(dense, 9), L)
width = np.interp(distance[:-1] * raw[-1] / distance[-1], raw, np.r_[left+right, left[0]+right[0]])
hw = np.interp(station, np.arange(L), smooth(width, 8), period=L) / 2
centre *= L / distance[-1]
tree = cKDTree(centre)


def trace(name):
    a = json.loads((src / name).read_text())['tel']
    return np.array([a[k] for k in 'xyz']).T / 10


# Fit one rigid transform for all laps. Project each reading geographically,
# not by cumulative speed, which drifts relative to the road in tight corners.
laps = np.vstack([trace(f'dry{i}') for i in (6, 9, 12, 15)])
a = laps[:, :2]
rotation = np.eye(2)
shift = (centre.max(0) + centre.min(0) - a.max(0) - a.min(0)) / 2
for _ in range(80):
    b = centre[tree.query(a @ rotation + shift)[1]]
    u, _, v = np.linalg.svd((a - a.mean(0)).T @ (b - b.mean(0)))
    rotation = u @ v
    shift = b.mean(0) - a.mean(0) @ rotation
error, j = tree.query(a @ rotation + shift)
assert np.linalg.det(rotation) > 0 and np.median(error) < 6
# Gaussian local mean on the loop. Divide by the filtered sample count
# because the car spends far longer in slow corners.
height = smooth(np.bincount(j, laps[:, 2], minlength=L), 26) / smooth(np.bincount(j, minlength=L).astype(float), 26)
height -= height.min()
x, north, y = [np.interp(station, np.arange(L), v, period=L) for v in (*centre.T, height)]
print('length before scaling', distance[-1], 'width', hw.min()*2, hw.max()*2,
      'relief', y.max(), 'grades', np.gradient(height).min(), np.gradient(height).max())

# Signed offsets checked against NOR in/out laps. Use the same road ribbon
# right through the S. Leave room for a wall and the inner radius of T1.
def offsets(points):
    return PchipInterpolator(*np.array(points).T)(station.clip(points[0][0], points[-1][0]))


lane = offsets([(-400, 2), (-355, 6), (-300, 18), (-220, 26), (-190, 25),
                (-130, 17.5), (235, 17.5), (320, 16), (370, 16), (415, 22),
                (475, 37), (560, 33), (700, 20), (780, 14), (865, 4.5)])
divider = offsets([(-308, 10.8), (-200, 14), (-130, 11), (385, 11),
                   (475, 20), (600, 17), (756, 10.8)])
pit = dict(s0=L-460, s1=L-195, s2=175, s3=805, box0=L-144, box1=120,
           wall0=L-368, wall1=696, laneD=17.5, boxD=21, garageD=25, wallD=11)
pit_d = np.where((station >= -402) & (station <= 870), lane, 0)
pit_wall = np.where((station >= -312) & (station <= 760), divider, 0)
wall_l = offsets([(-900, 19), (-430, 15), (-300, 26), (-220, 38), (-130, 25),
                  (240, 25), (370, 22), (415, 30), (480, 45), (580, 40),
                  (700, 28), (800, 20), (900, 15), (1350, 20), (1700, 16),
                  (2020, 36), (2300, 22), (2450, 15), (2730, 28), (3200, 17)])
wall_r = offsets([(-900, 26), (-500, 13), (-100, 12), (120, 13), (350, 44),
                  (470, 16), (700, 30), (950, 16), (1420, 50), (1600, 28),
                  (1900, 17), (2350, 18), (2460, 32), (2730, 15), (3100, 30), (3280, 44)])

# Independent check of handedness and travel direction from pit traces.
# Ignore the stationary part of the in-lap and the flying part of the out-lap.
if '--check-pit' in sys.argv:
    tangent = np.roll(centre, -1, 0) - np.roll(centre, 1, 0)
    tangent /= np.linalg.norm(tangent, axis=1)[:, None]
    for file, stations in [('26_tel', [-220, -100, 0, 60]), ('27_tel', [420, 475, 600, 700, 780])]:
        path = trace(file)[:, :2] @ rotation + shift
        ix = tree.query(path)[1]
        along = (ix + 1000) % L - 1000
        delta = path - centre[ix]
        lateral = tangent[ix, 0] * delta[:, 1] - tangent[ix, 1] * delta[:, 0]
        if file == '26_tel':
            along[:np.argmax(along) + 1] = -1000  # discard the start of the flying lap
        previous = -1
        for m in stations:
            samples = np.flatnonzero(abs(along - m) < 20)
            assert len(samples) and samples[0] > previous, (file, m)
            previous = samples[-1]
            measured = np.median(lateral[samples])
            model = lane[np.argmin(abs(station - m))]
            print(f'{file} {m:4} m: left {measured:.1f} m, model {model:.1f} m')
            assert measured > 8 and abs(measured - model) < 8

# Art-directed terrain. Blend from the measured road into the bowl, then
# raise the neighbourhoods around the rim. No external DEM is embedded.
z = -north
grid = dict(x0=-600, z0=-1260, cell=12, w=146, h=182)
gx, gz = np.meshgrid(-600 + np.arange(146)*12, -1260 + np.arange(182)*12)
dist, near = cKDTree(np.c_[x,z]).query(np.stack([gx,gz], axis=-1))


def ramp(a, b, u):
    t = np.clip((u-a)/(b-a), 0, 1)
    return t*t*(3-2*t)


dx, dz = gx-270, gz+200
radius = np.hypot(dx/385, dz/575)
fold = 9*np.sin(gx/83 + gz/165) + 6*np.cos(gz/49 - gx/90) + 2*np.cos(gx/25)
rim = ramp(.79, 1.53, radius)
basin = 7 - .022*dx + 5*np.cos(gz/118) + rim*(41 + fold) + .21*fold
ground = gaussian_filter(y[near], 2) - 1.2
ground += ramp(20, 195, dist)*(basin-ground)
# A low inlet behind the back straight. Leave dry land between it and T4.
water = np.hypot((gx-823)/137, (gz+151+32*np.sin(gx/56))/254)
ground += (1-ramp(.78, 1.27, water))*(-6-ground)
angle = np.arange(96)*2*np.pi/96
ridges = [h+11*np.sin(5*angle+i)+6*np.sin(13*angle-2*i)+4*np.cos(21*angle)
          for i, h in enumerate([39, 68, 104])]
radii = [r + 15*np.cos(4*angle-i) for i, r in enumerate([150, 225, 310])]


def pack(a, delta=True):
    v = np.rint(np.asarray(a, float)).astype(np.int64).ravel(); v = np.diff(v, prepend=0) if delta else v
    b = bytearray()
    for q in v.tolist():
        u = (q << 1) ^ (q >> 63)
        while u > 127: b.append(u & 127 | 128); u >>= 7
        b.append(u)
    return base64.b64encode(bytes(b)).decode()


# Intermediate columns keep the lane markings and grade well sampled
# even where the T2 exit is almost forty metres from the centre.
offs = [3, 7, 11, 15, 20, 25, 29, 80]
verge = pack(np.zeros(len(offs) * n))
flat = pack(np.zeros(n))
road = dict(n=n, length=L, x=pack(x*1000), z=pack(z*1000), y=pack(y*1000),
            hw=pack(hw*100), cross=flat, offs=offs, tabL=verge, tabR=verge,
            wallL=pack((wall_l-hw)*10), wallR=pack((wall_r-hw)*10),
            apronL=pack(np.where(pit_d > 0, wall_l-hw, 3)*10),
            apronR=pack(np.full(n, 35)), runL=pack((pit_d == 0)*1), runR=flat,
            pitD=pack(pit_d*100), pitWall=pack(pit_wall*100), pit=pit,
            loop=[0, 0], exit=dict(x='', z=''), land=dict(**grid, y=pack(ground*8)),
            wood=dict(**grid, rle='', cover=''), lots=[], buildings=[], roads=[],
            far=dict(n=96, cx=270, cz=-200, h=pack(ridges), r=pack(radii)))
out.write_text('// Generated by tools/interlagos/build.py. Sources and licences in tools/interlagos/README.md.\n'
               'export const INTERLAGOS_DATA = ' + json.dumps(road, separators=(',', ':')) + ';\n')
