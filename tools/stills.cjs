/**
 * The pictures on the cards of the missions and the licences, taken in the game itself: puts the cars in place, lets the world run for a moment and photographs it.
 *   npx vite --port 5200 &   node tools/stills.cjs [id,id] [--out public/stills] [--draft] [--q ultra]
 * A scene is a place on the road, the cars round it (metres ahead, metres to the left of the line, speed in km/h) and a camera seen from one of them.
 * `gp` names the circuit of an ordinary race (the pictures of the circuit picker and the calendar, at-<circuit>, and of the start screen).
 * `teams` chooses who drives the cars after the player's own (cars[1], cars[2] ...), `clean` wipes smoke and skid marks that many frames before the picture (cars put on the road at speed smoke for a moment).
 * `garage` photographs the car of the menus in its own room, in that team's paint.
 * A lesson (`lesson`, `p`) is the instructor's own run, stopped p metres in; `practice` puts the car alone on a circuit.
 */
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const draft = process.argv.includes('--draft'), OUT = arg('out', path.join(__dirname, '../public/stills')), only = (process.argv[2] ?? '').startsWith('--') ? [] : (process.argv[2] ?? '').split(',').filter(Boolean);
const SCENES = require('./stills.scenes.cjs');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), W = draft ? 960 : 1920, H = draft ? 540 : 1080, p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  p.on('pageerror', (e) => console.log('[pageerror]', e.message)); fs.mkdirSync(OUT, { recursive: true });
  await p.goto(`http://127.0.0.1:${arg('port', '5200')}/?q=${arg('q', draft ? 'high' : 'ultra')}`); await p.evaluate(() => localStorage.setItem('flash-one/ui', JSON.stringify({ way: true, v: 2, done: { race: 1, duel: 1, tt: 1 } }))); await p.reload(); await p.click('.entry__guest button');
  await p.waitForFunction(() => window.__game && __game.ui.page && __game.showroom.room, null, { timeout: 120000 });
  for (const id of only.length ? only : Object.keys(SCENES)) {
    const q = SCENES[id], t0 = Date.now(); let said = '';
    if (q.garage) said = await p.evaluate(async (q) => {
      const g = __game, { blankShot } = await import('/src/render/shot.ts'); if (g.state !== 'menu') g.quitToMenu(); if (!g.loop0) g.loop0 = g.frame; g.frame = () => {}; const S = g.showroom, V = S.update(0), r = S.room; S.show(q.garage, 0); S.stage('title'); for (let i = 0; i < 1200 && !r.car.ready; i++) await new Promise((f) => setTimeout(f, 50));
      if (!r.car.ready) throw new Error('the car of the garage did not get ready'); for (let i = 0; i < 90; i++) S.update(1 / 30); r.setShot({ ...blankShot(), ...q.shot }, true); S.update(.001); document.querySelector('.ui').style.visibility = 'hidden'; for (let i = 0; i < 3; i++) g.engine.render([V], 1 / 60); return 'garage';
    }, q); else {
    await p.evaluate(async ([id, q]) => {
      const g = __game, { missionById } = await import('/src/sim/mission.ts'), m = missionById(q.mission ?? id), me = { name: 'YOU', code: 'YOU', teamId: 'mirae', seat: 0, compound: 'M', assists: { ...g.settings.assists } }; if (g.loop0) { delete g.loop0; delete g.frame; }
      if (q.gp) { g.startRace({ mode: 'gp', circuitId: q.gp, laps: 5, weather: q.weather ?? 'dry', difficulty: 1, grid: q.from ?? 1, cars: q.cars?.length ?? 20, players: [me] }); return; }
      if (q.lesson || q.practice) { g.startRace({ mode: q.lesson ? 'school' : 'practice', lesson: q.lesson, circuitId: q.practice ?? 'hanbit', laps: 99, weather: q.weather ?? 'dry', difficulty: 1, grid: 1, cars: 1, players: [me] }); return; }
      g.startRace({ mode: 'mission', mission: m.id, circuitId: m.circuitId, laps: m.laps, weather: m.weather, difficulty: m.difficulty, grid: m.grid, cars: m.cars, players: [{ name: 'YOU', code: 'YOU', teamId: 'mirae', seat: 0, compound: m.compound, assists: { ...g.settings.assists } }] });
    }, [id, q]);
    await p.waitForFunction(() => ['intro', 'race', 'demo'].includes(__game.state), null, { timeout: 240000 });
    said = await p.evaluate(async ([q, src]) => {
      const g = __game, { placeShot, blankShot } = await import('/src/render/shot.ts'); g.loop0 = g.frame; g.frame = () => {}; g.bot = 1; if (!q.lesson) g.fastForward(.02); const s = g.session, L = s.track.length, R = g.engine.render, at = (x) => ((x % L) + L) % L;
      const me = s.cars.find((c) => c.player === 0), rest = s.cars.filter((c) => c !== me), picked = (q.teams ?? []).map((t) => { const i = rest.findIndex((c) => c.team.id === t); return i < 0 ? null : rest.splice(i, 1)[0]; }).filter(Boolean), list = [me, ...picked, ...rest]; if (q.gp) g.settings.racingLine = 'off'; if (q.lesson) { g.engine.render = () => {}; g.demo.again(); let k = 0; while (g.run.p < q.p && k++ < 9000) g.tick(1 / 60); q.run = 0; if (q.bare) g.marks.root.visible = false; } else s.tutor = null; if (!q.grid && !q.lesson) { s.phase = 'race'; s.lightsLit = 0; g.lights = 0; g.scenery.setLights(0); }
      if (!q.grid && !q.lesson) { s.time = Math.max(40, s.time); s.rolling = true; list.forEach((c, i) => { const w = q.cars[i]; s.launchDone[c.id] = true; const x = w ? at(q.s + w[0]) : at(q.s + L / 2 + i * 60); s.setCar(c.id, x, s.track.line[s.track.idx(x)] * (q.free ? 0 : 1) + (w ? w[1] : 0), (w ? w[2] : 150) / 3.6, L + q.s + (w ? w[0] : -L / 2)); if (w && w[3]) { c.compound = w[3]; } }); }
      if (q.wet !== undefined) { const w = s.weather; w.update = () => {}; w.rain = q.rain ?? 0; w.wet = q.wet; w.wetLine = q.wetLine ?? q.wet; w.cloud = q.cloud ?? .8; }
      const f = q.before ? new Function('g', 's', 'me', 'list', q.before) : null; if (f) f(g, s, me, list);
      g.engine.render = () => {}; const n = Math.round((q.run ?? .8) * 60), hold = q.hold ? new Function('g', 's', 'me', 'list', 'i', q.hold) : null;
      for (let i = 0; i < n; i++) { if (hold) hold(g, s, me, list, i); if (i === n - q.clean) g.fx.clear(); if (i === n - 2) g.engine.render = R; g.tick(1 / 60); }
      g.engine.render = R; const c = list[q.on ?? 0], cam = g.rigs[0].cam, shot = { ...blankShot(), ...q.shot }; let v = g.activeViews[0]; if (cam.view) cam.clearViewOffset(); placeShot(cam, shot, c.x, c.y, c.z, c.yaw); if (q.roll) cam.rotateZ(q.roll); cam.updateMatrixWorld(); v.camera = cam; v.ownCar = -1; v.cockpit = false; v.speed = q.blur ?? 40; v.wetLens = q.lens ?? 0;
      for (const G of g.guides) G.visible = false; g.engine.scene.traverse((o) => { if (o.name === 'guide-line') o.visible = false; });
      if (q.lesson) { g.engine.render = () => {}; const r = g.demo.rate; g.demo.rate = () => 1; g.tick(1 / 60); g.demo.rate = r; g.engine.render = R; v = g.activeViews[0]; v.camera = cam; v.ownCar = -1; v.cockpit = false; v.speed = q.blur ?? 40; v.wetLens = q.lens ?? 0; placeShot(cam, shot, c.x, c.y, c.z, c.yaw); if (q.roll) cam.rotateZ(q.roll); cam.updateMatrixWorld(); }
      for (let i = 0; i < 3; i++) R.call(g.engine, [v], 1 / 60);
      document.querySelector('.ui').style.visibility = 'hidden'; const post = q.after ? new Function('g', 's', 'me', 'list', q.after)(g, s, me, list) : ''; void src;
      return [g.state, s.time.toFixed(1), list.slice(0, 4).map((c) => c.driver.code + ' s' + c.s.toFixed(0) + ' d' + c.d.toFixed(1) + ' ' + (c.speed * 3.6).toFixed(0)).join(' | '), post].join(' ');
    }, [q, id]); }
    const png = await p.screenshot({ path: draft ? path.join(OUT, id + '.png') : undefined });
    if (!draft) for (const [suffix, w, h, k] of [['', 1920, 1080, q.k ?? .8], ['-s', 480, 270, .78]]) {
      const url = await p.evaluate(async ([src, w, h, k]) => { const i = new Image(); i.src = 'data:image/png;base64,' + src; await i.decode(); const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, w, h); return c.toDataURL('image/webp', k); }, [png.toString('base64'), w, h, k]);
      fs.writeFileSync(path.join(OUT, id + suffix + '.webp'), Buffer.from(url.split(',')[1], 'base64'));
    }
    await p.evaluate(() => { document.querySelector('.ui').style.visibility = ''; });
    console.log(id.padEnd(9), ((Date.now() - t0) / 1000).toFixed(0) + 's', said);
  }
  await b.close();
})();
