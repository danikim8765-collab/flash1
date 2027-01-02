"""What one hears: a hall that breathes, a heart under it, the light that passes over the paint, the clack of the lamps, then the engine of the game (engine-sound.cjs).
   python sound.py <folder with engine.f32> <out.wav> [--stars]     --stars draw|cut|high|low: where the light flares on chrome. A blade, drawn or cutting; or the star of an old cartoon, one thin line of sound, high or lower"""
import sys, wave
import numpy as np
R, LONG = 48000, 10.6; N = int(R * LONG); T = np.arange(N) / R; G = np.random.default_rng(4)
def ease(a, b, x): x = np.clip((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x)
def band(x, lo, hi):
    F = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / R); return np.fft.irfft(F * (1 / (1 + (lo / np.maximum(f, 1e-3)) ** 4)) * (1 / (1 + (f / hi) ** 4)), len(x))
def put(out, at, x, l=1., r=1.):
    i = int(at * R); n = min(len(x), N - i)
    if n > 0: out[i:i + n, 0] += x[:n] * l; out[i:i + n, 1] += x[:n] * r


def blade(how, size, seed):
    """steel, not a bell: a long thin bar rings in many places at once, far apart and in no scale, and its edge adds a crowd of close, high ones that beat against each other.
    What sets it off is the scrape of the draw, grains of it ever faster, running along the blade from hilt to tip"""
    B = np.random.default_rng(seed); n = int(1.5 * R); t = np.arange(n) / R; draw = how == 'draw'; L = .20 * size if draw else .022
    bar = [f for f in (118. * (2 * i + 1) ** 2 / 9 * (1 + .01 * B.standard_normal()) for i in range(1, 30)) if 2300 < f < 15500]; edge = list(np.exp(B.uniform(np.log(4200), np.log(14500), 26))); F = np.array(bar + edge)
    def ring(x):
        h = np.zeros(n)
        for i, f in enumerate(F):
            w = (abs(np.sin((i + 1.5) * np.pi * x)) + .15) * (1. if i < len(bar) else .55) * (f / 6000) ** (.35 if f < 6000 else -.5); d = (7. if draw else 10.) / size ** .5 * (f / 5000) ** .8; h += np.sin(2 * np.pi * f * t + B.uniform(0, 6.28)) * np.exp(-t * d) * w
        return h
    env = np.clip(t / (L * .8), 0, 1) ** 1.3 * (t < L) if draw else np.exp(-t / .006) * (t < L); grain = .35 + .65 * (np.sin(2 * np.pi * np.cumsum(260 + 900 * np.clip(t / L, 0, 1) ** 2) / R) > .2); x = B.standard_normal(n) * env * (grain if draw else 1.); go = np.clip(t / L, 0, 1)
    f2 = lambda a, b: np.fft.irfft(np.fft.rfft(a, 2 * n) * np.fft.rfft(b, 2 * n), 2 * n)[:n]; y = f2(x * (1 - go), ring(.13)) + f2(x * go, ring(.47)); y /= np.abs(y).max(); y += band(x, 5000, 15000) / np.abs(x).max() * .8
    y = band(y, 2600, 17000); return y / np.abs(y).max() * np.clip((1.5 - t) / .2, 0, 1)


def star(how):
    """the glint of a hand drawn star: one line, thin and straight. A short hiss that closes on a single tone, and the tone runs out and is gone: no second note, no echo, no trembling"""
    n = int(1. * R); t = np.arange(n) / R; B = np.random.default_rng(3); top = {'high': 5400., 'low': 3700.}[how]; q = np.maximum(t - .030, 0)
    f = top * (1 - .30 * np.exp(-t / .016)); on = np.clip(t / .030, 0, 1) ** 2; fall = np.exp(-q * 5.2)
    y = sum(a * np.exp(-q * d) * np.sin(2 * np.pi * np.cumsum(f * m + c) / R) for m, c, a, d in ((1, 0, 1., 0), (1, 4.5, .30, 0), (1.5, 0, .22, 5), (2, 0, .34, 3), (2.5, 0, .10, 8))) * on * fall
    hiss = B.standard_normal(n); y += band(hiss, 5500, 14000) * np.clip(t / .008, 0, 1) * np.exp(-np.maximum(t - .012, 0) / .022) * .9 + band(hiss, top * .97, top * 1.03) * on * fall * 1.1
    y = band(y, 1500, 17000); return y / np.abs(y).max() * np.clip((1. - t) / .2, 0, 1)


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
    if chrome in ('draw', 'cut'):
        for at, side, k, size in ((2.95, .3, .62, .7), (3.42, -.25, 1., 1.), (4.25, .35, 1., .9), (5.02, -.4, .8, .65), (6.50, .2, .8, .6), (6.86, -.25, 1.15, 1.1)):
            x = blade(chrome, size, int(at * 100)); put(out, at - (.13 * size if chrome == 'draw' else .012), x * .24 * k, 1 - max(0, side), 1 + min(0, side))
    elif chrome:
        # once a shot, where the largest star opens: more of them, and it is broken glass again
        x = star(chrome)
        for at, side, k in ((3.42, -.2, 1.), (4.25, .25, 1.), (6.75, -.1, 1.7)): put(out, at - .035, x * .20 * k, 1 - max(0, side), 1 + min(0, side))
    e = np.fromfile(src + '/engine.f32', np.float32).reshape(-1, 2)[:N]; far = 1 - .62 * ease(8.9, 9.9, T[:len(e)]); out[:len(e)] += e * 2.9 * far[:, None]   # it drives away from us
    # the hall answers
    n = int(1.1 * R); tail = np.stack([G.standard_normal(n), G.standard_normal(n)], 1) * np.exp(-np.arange(n) / R * 5.2)[:, None]; L = N + n; wet = np.stack([np.fft.irfft(np.fft.rfft(out[:, c], L) * np.fft.rfft(tail[:, c], L), L)[:N] for c in range(2)], 1); wet = np.stack([band(wet[:, c], 120, 4200) for c in range(2)], 1); out += wet * .011
    out *= (1 - ease(9.98, 10.5, T))[:, None]; out = np.tanh(out * 1.25) * .92; w = wave.open(dst, 'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(R); w.writeframes((out * 32767).astype('<i2').tobytes()); w.close()
    for a in range(10): q = out[a * R:(a + 1) * R]; print(a, 'rms', round(20 * np.log10(np.sqrt((q ** 2).mean()) + 1e-9), 1), 'peak', round(float(np.abs(q).max()), 2))


main(sys.argv[1], sys.argv[2], sys.argv[sys.argv.index('--stars') + 1] if '--stars' in sys.argv else None)
