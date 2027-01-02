/**
 * Takes the close-up car (src/render/car/hero) out of the game for the studio (studio.py): every mesh, the wheels, and the paint of each car asked for.
 *   npx vite --port 5200 &   node tools/film/export.cjs <folder> [team:coat,team:coat ...]
 * `coat` is the number of the paint in COATS.paint (data/look.ts): 0 = the team's own, the last two are chrome and gold chrome.
 * Nothing is modelled twice: change the car in the game, run this again, and the film has the new one.
 */
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const OUT = process.argv[2], CARS = (process.argv[3] ?? 'mirae:0').split(',').map((s) => s.split(':'));
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage(); p.on('pageerror', (e) => console.log('[pageerror]', e.message));
  await p.goto(`http://127.0.0.1:${process.env.PORT ?? 5200}/dev/parts.html`); await p.addStyleTag({ url: '/src/styles/fonts.css' });
  const save = (name, b64) => fs.writeFileSync(path.join(OUT, name), Buffer.from(b64, 'base64'));
  const geo = await p.evaluate(async () => {
    const { HeroParts, stockFit, ASSEMBLIES, HUB } = await import('/src/render/car/hero/index.ts'), { wheel } = await import('/src/render/car/hero/wheel.ts');
    const b64 = (a) => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
    const pack = (d) => { const o = { n: d.position.length / 3, wide: d.index instanceof Uint32Array }; for (const k of ['position', 'normal', 'uv', 'mat', 'part', 'index', 'fx', 'col']) if (d[k]) o[k] = b64(d[k]); return o; };
    const out = { hub: HUB, meshes: {}, hubs: {} }; for (const [id, d] of new HeroParts().fit(stockFit())) { out.meshes[id] = pack(d); out.hubs[id] = ASSEMBLIES.find((a) => a.id === id).hub ?? -1; }
    out.meshes.wheelF = pack(wheel(.15)); out.meshes.wheelR = pack(wheel(.19)); return out;
  });
  fs.writeFileSync(path.join(OUT, 'car.json'), JSON.stringify(geo));
  const png = (fn, arg) => p.evaluate(fn, arg);
  for (const [n, u] of Object.entries(await png(async () => {
    await (await import('/src/render/car/assets.ts')).loadFonts(); const { flankTexture } = await import('/src/render/car/hero/wheel.ts'), { stickerTexture } = await import('/src/render/car/hero/stickers.ts'), { grainTexture } = await import('/src/render/car/hero/surface.ts');
    const url = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'), im = x.createImageData(w, h); f(im.data); x.putImageData(im, 0, 0); return c.toDataURL('image/png').split(',')[1]; };
    const s = flankTexture().image, g = grainTexture().image, k = stickerTexture().image;
    return { flank: url(s.width, s.height, (d) => { for (let i = 0; i < s.width * s.height; i++) { d[i * 4] = s.data[i * 2]; d[i * 4 + 1] = s.data[i * 2 + 1]; d[i * 4 + 3] = 255; } }), grain: url(g.width, g.height, (d) => { for (let i = 0; i < g.width * g.height; i++) { for (let j = 0; j < 3; j++) d[i * 4 + j] = g.data[i * 4 + j]; d[i * 4 + 3] = 255; } }), sticker: k.toDataURL('image/png').split(',')[1] };
  }))) save(n + '.png', u);
  for (const [team, coat] of CARS) {
    const r = await png(async ([team, coat]) => {
      const { teamById } = await import('/src/data/teams.ts'), { COATS, dress, rim } = await import('/src/data/look.ts'), { livery, finishOf } = await import('/src/render/car/assets.ts'); const look = { paint: COATS.paint[coat].id, wheel: '', helmet: '' }, t = dress(teamById(team), look), S = 4096, d = livery({ team: t, drivers: [t.drivers[0], t.drivers[1]] }, S, false, true);
      const c = document.createElement('canvas'); c.width = c.height = S; c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(d), S, S), 0, 0);
      return { png: c.toDataURL('image/png').split(',')[1], info: { team, coat, name: COATS.paint[coat].name, finish: t.finish, surface: finishOf(t).toArray(), primary: t.primary, secondary: t.secondary, accent: t.accent, rim: rim(t, look) } };
    }, [team, +coat]);
    save(`paint-${team}-${coat}.png`, r.png); fs.writeFileSync(path.join(OUT, `paint-${team}-${coat}.json`), JSON.stringify(r.info)); console.log(team, coat, r.info.name, r.info.finish);
  }
  await b.close();
})();
