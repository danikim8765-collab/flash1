"""What one hears: a hall that breathes, a heart under it, the light that passes over the paint, the clack of the lamps, then the engine of the game (engine-sound.cjs).
   python sound.py <folder with engine.f32> <out.wav> [--stars]     --stars: the blade of light on chrome"""
import sys, wave
import numpy as np
R, LONG = 48000, 10.6; N = int(R * LONG); T = np.arange(N) / R; G = np.random.default_rng(4)
def ease(a, b, x): x = np.clip((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x)
def band(x, lo, hi):
    F = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / R); return np.fft.irfft(F * (1 / (1 + (lo / np.maximum(f, 1e-3)) ** 4)) * (1 / (1 + (f / hi) ** 4)), len(x))
def put(out, at, x, l=1., r=1.):
    i = int(at * R); n = min(len(x), N - i)
    if n > 0: out[i:i + n, 0] += x[:n] * l; out[i:i + n, 1] += x[:n] * r


def main(src, dst, chrome):
    out = np.zeros((N, 2)); noise = [G.standard_normal(N) for _ in range(2)]
    for c in range(2):
        # the hall: air, and a low chord that opens until the engine fires
        rise = ease(0, 1.2, T) * (1 - .75 * ease(5.45, 5.6, T)) * (1 - ease(8.4, 9.4, T)); out[:, c] += band(noise[c], 60, 420) * .012 * rise
        for f, a in ((36.7, .10), (55., .075), (73.4, .05), (110.2, .022), (146.8, .012)): out[:, c] += np.sin(2 * np.pi * f * (1 + (c - .5) * .0016) * T + c * 1.3 + f) * a * .62 * rise * (.8 + .2 * np.sin(T * 1.7 + f))
        # tension: what rises to the moment the engine catches
        up = ease(3.0, 5.5, T) ** 2 * (T < 5.55); out[:, c] += band(noise[c], 900, 5200) * .05 * up; out[:, c] += np.sin(2 * np.pi * np.cumsum(110 + 110 * ease(2.5, 5.55, T)) / R) * .030 * up
        # the lamp that passes over the paint, shot by shot
        for a, b, m, g in ((2.3, 3.75, 3.1, .10), (3.75, 5.2, 4.5, .12)): w = np.exp(-((T - m) / .38) ** 2); out[:, c] += band(noise[c] * w, 300, 2600) * g * (1. if c == (m > 4) else .6)
        # the white of the day at the end
        out[:, c] += band(noise[c] * ease(8.9, 9.92, T) ** 2 * (1 - ease(9.95, 10.5, T)), 200, 6000) * .16
    # a heart, a little faster each time
    t = np.arange(int(.4 * R)) / R; thump = np.sin(2 * np.pi * (44 * t + 2.2 * (1 - np.exp(-t * 32)))) * np.exp(-t * 13); at, gap = .75, 1.02
    while at < 5.3: k = .30 + .30 * at / 5.3; put(out, at, thump * k, 1, 1); put(out, at + .24 * gap ** .5, thump * k * .62, 1, 1); at += gap; gap *= .925
    # a switch for every row of lamps, from the back of the hall to the door, and the hum they leave
    t = np.arange(int(.5 * R)) / R
    for i in range(6): x = band(G.standard_normal(len(t)) * np.exp(-t * 85), 350, 5200) * .75 + np.sin(2 * np.pi * (92 - i * 4) * t) * np.exp(-t * 17) * .55; put(out, 6.15 + .15 * i, x * (.38 + .055 * i), 1 - .07 * i, .65 + .07 * i)
    out += (np.sin(2 * np.pi * 120 * T) * .006 * ease(6.2, 7, T) * (1 - ease(8.4, 9.6, T)))[:, None]
    # the catch is felt before it is heard
    t = np.arange(int(1.2 * R)) / R; boom = np.sin(2 * np.pi * (34 * t + 3.2 * (1 - np.exp(-t * 14)))) * np.exp(-t * 4.2); put(out, 5.55, boom * .62); put(out, 8.15, boom * .5)
    if chrome:
        # a blade drawn through the air, where a star flares: a hiss that climbs, with a thin edge of steel in it. No notes: bells made it sound like breaking glass
        t = np.arange(int(.42 * R)) / R; B = np.random.default_rng(9); env = np.clip(t / .045, 0, 1) ** 2 * np.exp(-np.maximum(t - .045, 0) * 15); up = 1 - np.exp(-t * 16)
        for at, side, k in ((2.95, .3, .8), (3.42, -.2, 1.), (4.25, -.4, 1.1), (5.02, .4, 1.5), (6.50, .2, 1.9), (6.86, -.2, 2.6)):
            hiss = B.standard_normal(len(t)); air = band(hiss, 4200, 9000) * (1 - up) + band(hiss, 7500, 15000) * up; edge = sum(np.sin(2 * np.pi * np.cumsum(f * (1 + .55 * up)) / R + f) * g for f, g in ((5230, .5), (5410, .4), (6890, .3), (7630, .22)))
            put(out, at - .05, (air * .30 + edge * .055) * env * .17 * k, 1 - max(0, side), 1 + min(0, side))
    e = np.fromfile(src + '/engine.f32', np.float32).reshape(-1, 2)[:N]; far = 1 - .62 * ease(8.9, 9.9, T[:len(e)]); out[:len(e)] += e * 2.9 * far[:, None]   # it drives away from us
    # the hall answers
    n = int(1.1 * R); tail = np.stack([G.standard_normal(n), G.standard_normal(n)], 1) * np.exp(-np.arange(n) / R * 5.2)[:, None]; L = N + n; wet = np.stack([np.fft.irfft(np.fft.rfft(out[:, c], L) * np.fft.rfft(tail[:, c], L), L)[:N] for c in range(2)], 1); wet = np.stack([band(wet[:, c], 120, 4200) for c in range(2)], 1); out += wet * .011
    out *= (1 - ease(9.98, 10.5, T))[:, None]; out = np.tanh(out * 1.25) * .92; w = wave.open(dst, 'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(R); w.writeframes((out * 32767).astype('<i2').tobytes()); w.close()
    for a in range(10): q = out[a * R:(a + 1) * R]; print(a, 'rms', round(20 * np.log10(np.sqrt((q ** 2).mean()) + 1e-9), 1), 'peak', round(float(np.abs(q).max()), 2))


main(sys.argv[1], sys.argv[2], '--stars' in sys.argv)
