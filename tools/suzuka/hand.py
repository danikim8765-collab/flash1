# Set by hand over the map; read by build.py. Distances along the lap are metres after the timing line (the first point of the csv).
# The pits: where the lane leaves and joins, the limit, the wall between it and the road, the garages, and |d| of lane, boxes, garage front and wall
PIT = dict(s0=-250, s1=-62, s2=352, s3=505, w0=-150, w1=338, g0=-24, g1=336, b0=10, b1=300, lane=15.5, box=20.7, garage=25.4, wall=10.6, strip=.7,
           outer=([-250, -200, -150, -110, -70, -40, 350, 380, 420, 505], [9, 17, 24, 24, 24, 25.4, 25.4, 24, 20.5, 13.5]))
DECKS = (4909, 4948)      # the bridge, from abutment to abutment
# rails the map does not know, or knows too far away to be worth driving to: [side, from, to, metres past the white line]
RAILS = [
    ('L', 296, 352, 5.6), ('L', 930, 1040, 17), ('L', 1100, 1190, 9.5), ('R', 1215, 1262, 15), ('R', 1096, 1200, 14.5), ('R', 930, 960, 11), ('R', 1560, 1660, 11), ('R', 1925, 1985, 9),
    ('L', 2360, 2412, 21), ('R', 2325, 2425, 14), ('R', 2430, 2486, 11), ('L', 2536, 2572, 8.2), ('R', 2528, 2584, 8.4), ('L', 2572, 2620, 8.5), ('R', 2690, 2745, 10),
    ('L', 2880, 2965, 7), ('R', 3120, 3330, 12), ('L', 3560, 3625, 13), ('L', 4030, 4080, 12), ('L', 4420, 4570, 12), ('R', 4430, 4530, 11),
    ('L', 4895, 4962, 5.4), ('R', 4893, 4960, 2.6), ('R', 5290, 5352, 13), ('R', 5352, 5425, 10), ('L', 5425, 5486, 15),
]
# gravel beds that are there and not on the map: [side, from, to, where it begins]
GRAVEL = [('R', 2872, 3004, 7), ('R', 3770, 4090, 7.5), ('L', 3380, 3520, 5)]
# lawn all the way, whatever the map says
LAWN = [('L', 5150, 5330), ('R', 4570, 4760), ('R', 1110, 1240), ('R', 1360, 1530)]
def span(a, b): return ((S - a) % OFFICIAL) <= ((b - a) % OFFICIAL)
def rails(side):
    k = np.abs(np.gradient(np.unwrap(np.arctan2(tan[:, 1], tan[:, 0])))) / 4
    for nm, a, b, w in RAILS: d = side[nm]['wall']; d[span(a, b)] = w
    # round the inside of a tight corner the rail keeps a radius of its own
    turn = np.gradient(np.unwrap(np.arctan2(tan[:, 1], tan[:, 0]))) / 4
    for nm, d in side.items(): inn = turn * d['sg'] > 1 / 120; d['wall'][inn] = np.minimum(d['wall'][inn], np.maximum(.78 / np.abs(turn[inn]) - HW[inn], 3.2))
    for nm, a, b, w in GRAVEL:
        if w: d = side[nm]; m = span(a, b); d['G'][m] |= ee > w; d['F'][m] |= (ee > 2.2) & (ee < w)
    for nm, a, b in LAWN: side[nm]['G'][span(a, b)] = False; side[nm]['F'][span(a, b)] |= ee > 2.0
def finish(side):
    # on the bridge there is no soil: tarmac from rail to rail
    for nm, d in side.items(): m = span(4899, 4958); d['run'][m] = 0; d['apron'][m] = d['wall'][m]
