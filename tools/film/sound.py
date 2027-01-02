"""What one hears: a hall that breathes, a heart under it, the light that passes over the paint, the clack of the lamps, then the engine of the game (engine-sound.cjs).
   python sound.py <folder with engine.f32> <out.wav> [--stars]     --stars: the chime of chrome"""
import sys, wave
import numpy as np
R, LONG = 48000, 9.6; N = int(R * LONG); T = np.arange(N) / R; G = np.random.default_rng(4)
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
        rise = ease(0, 1.2, T) * (1 - .75 * ease(5.45, 5.6, T)) * (1 - ease(8.4, 9.1, T)); out[:, c] += band(noise[c], 60, 420) * .012 * rise
        for f, a in ((36.7, .10), (55., .075), (73.4, .05), (110.2, .022), (146.8, .012)): out[:, c] += np.sin(2 * np.pi * f * (1 + (c - .5) * .0016) * T + c * 1.3 + f) * a * .62 * rise * (.8 + .2 * np.sin(T * 1.7 + f))
        # tension: what rises to the moment the engine catches
        up = ease(3.0, 5.5, T) ** 2 * (T < 5.55); out[:, c] += band(noise[c], 900, 5200) * .05 * up; out[:, c] += np.sin(2 * np.pi * np.cumsum(110 + 110 * ease(2.5, 5.55, T)) / R) * .030 * up
        # the lamp that passes over the paint, shot by shot
        for a, b, m, g in ((2.3, 3.75, 3.1, .10), (3.75, 5.2, 4.5, .12)): w = np.exp(-((T - m) / .38) ** 2); out[:, c] += band(noise[c] * w, 300, 2600) * g * (1. if c == (m > 4) else .6)
        # the white of the day at the end
        out[:, c] += band(noise[c] * ease(8.35, 8.98, T) ** 2 * (1 - ease(8.98, 9.5, T)), 200, 6000) * .16
    # a heart, a little faster each time
    t = np.arange(int(.4 * R)) / R; thump = np.sin(2 * np.pi * (44 * t + 2.2 * (1 - np.exp(-t * 32)))) * np.exp(-t * 13); at, gap = .75, 1.02
    while at < 5.3: k = .30 + .30 * at / 5.3; put(out, at, thump * k, 1, 1); put(out, at + .24 * gap ** .5, thump * k * .62, 1, 1); at += gap; gap *= .925
    # a switch for every row of lamps, from the back of the hall to the door, and the hum they leave
    t = np.arange(int(.5 * R)) / R
    for i in range(6): x = band(G.standard_normal(len(t)) * np.exp(-t * 85), 350, 5200) * .75 + np.sin(2 * np.pi * (92 - i * 4) * t) * np.exp(-t * 17) * .55; put(out, 6.15 + .15 * i, x * (.38 + .055 * i), 1 - .07 * i, .65 + .07 * i)
    out += (np.sin(2 * np.pi * 120 * T) * .006 * ease(6.2, 7, T) * (1 - ease(8.2, 9, T)))[:, None]
    # the catch is felt before it is heard
    t = np.arange(int(1.2 * R)) / R; boom = np.sin(2 * np.pi * (34 * t + 3.2 * (1 - np.exp(-t * 14)))) * np.exp(-t * 4.2); put(out, 5.55, boom * .62); put(out, 8.15, boom * .5)
    if chrome:
        t = np.arange(int(1.5 * R)) / R
        for k, (s, f) in enumerate(((2.95, 2093), (3.10, 2637), (3.42, 3136), (3.62, 2349), (3.98, 2637), (4.25, 3520), (4.55, 3136), (4.85, 4186), (5.02, 3520), (6.58, 3136), (6.75, 4186), (6.95, 5274))):
            x = sum(np.sin(2 * np.pi * f * m * t) * a * np.exp(-t * d) for m, a, d in ((1, 1, 4.5), (2.01, .5, 7), (2.99, .28, 10), (5.4, .12, 18))) * (1 - np.exp(-t * 900)); put(out, s, x * .020, *((1, .55) if k % 2 else (.55, 1)))
    e = np.fromfile(src + '/engine.f32', np.float32).reshape(-1, 2)[:N]; out[:len(e)] += e * 2.9
    # the hall answers
    n = int(1.1 * R); tail = np.stack([G.standard_normal(n), G.standard_normal(n)], 1) * np.exp(-np.arange(n) / R * 5.2)[:, None]; L = N + n; wet = np.stack([np.fft.irfft(np.fft.rfft(out[:, c], L) * np.fft.rfft(tail[:, c], L), L)[:N] for c in range(2)], 1); wet = np.stack([band(wet[:, c], 120, 4200) for c in range(2)], 1); out += wet * .011
    out *= (1 - ease(9.05, 9.55, T))[:, None]; out = np.tanh(out * 1.25) * .92; w = wave.open(dst, 'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(R); w.writeframes((out * 32767).astype('<i2').tobytes()); w.close()
    for a in range(9): q = out[a * R:(a + 1) * R]; print(a, 'rms', round(20 * np.log10(np.sqrt((q ** 2).mean()) + 1e-9), 1), 'peak', round(float(np.abs(q).max()), 2))


main(sys.argv[1], sys.argv[2], '--stars' in sys.argv)
