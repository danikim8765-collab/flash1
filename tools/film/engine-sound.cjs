/** The engine, the shutter and the tyres of the film, played by the game's own sound (src/audio/garage.ts) against the clock of film.py, into <folder>/engine.f32 (stereo, 48 kHz). sound.py mixes the rest in.
 *   npx vite --port 5200 &   node tools/film/engine-sound.cjs <folder> */
const { chromium } = require('playwright'), fs = require('fs'), path = require('path'), OUT = process.argv[2];
(async () => {
  const b = await chromium.launch(), p = await b.newPage(); p.on('pageerror', (e) => console.log('[pageerror]', e.message)); await p.goto(`http://127.0.0.1:${process.env.PORT ?? 5200}/dev/parts.html`);
  const r = await p.evaluate(async () => {
    const { SampleBank } = await import('/src/audio/bank.ts'), { Mixer } = await import('/src/audio/mixer.ts'), { GarageSound } = await import('/src/audio/garage.ts'); const bank = new SampleBank(); bank.start(); await bank.ready;
    const rate = 48000, len = 10.6, ctx = new OfflineAudioContext(2, len * rate, rate), mix = new Mixer(ctx, bank, ctx.destination, false); mix.apply({ master: .8, engine: .85, sfx: .85, ambience: .7, music: .55 });
    const g = new GarageSound(ctx, bank, mix); for (const k of ['lamp0', 'lamp1', 'lamp2']) g.done.add(k); // film.py has six rows, sound.py clacks them
    const at = (t, a) => (t >= a ? t - a : -1), say = (t) => g.tell({ fire: at(t, 5.55 - .85), call: at(t, 7.6), door: at(t, 7.5), go: at(t, 8.15), kmh: Math.max(0, t - 8.15) * 18 * 3.6, wet: 0 }); say(0);
    for (let i = 1; i < len * 30; i++) { const q = Math.round((i / 30) * rate / 128) * 128 / rate; if (q < len) void ctx.suspend(q).then(() => { say(ctx.currentTime); void ctx.resume(); }); }
    const o = await ctx.startRendering(), enc = (x) => { const u = new Uint8Array(x.buffer, x.byteOffset, x.byteLength); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); }; return [enc(o.getChannelData(0)), enc(o.getChannelData(1))];
  });
  const [l, q] = r.map((x) => { const u = Buffer.from(x, 'base64'); return new Float32Array(u.buffer, u.byteOffset, u.length / 4); }), o = new Float32Array(l.length * 2); for (let i = 0; i < l.length; i++) { o[i * 2] = l[i]; o[i * 2 + 1] = q[i]; } fs.writeFileSync(path.join(OUT, 'engine.f32'), Buffer.from(o.buffer)); await b.close();
})();
