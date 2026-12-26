/**
 * End-to-end drive with real keyboard events through the whole game (input → physics → cameras → HUD), drawing switched off so it runs faster than life.
 * node tools/keydrive.cjs "?auto=gp&c=marea&laps=1&w=dry&q=low" shots/out [pace 0.9] [max game seconds 130] [--port 5200] [--shots 20,60]
 */
const { chromium } = require('playwright');
const a = process.argv.slice(2), opt = (k, d) => { const i = a.indexOf('--' + k); return i >= 0 ? a[i + 1] : d; };
const pace = +(a[2] && !a[2].startsWith('--') ? a[2] : 0.9), max = +(a[3] && !a[3].startsWith('--') ? a[3] : 130), shots = opt('shots', '').split(',').filter(Boolean).map(Number);
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'] });
  const p = await b.newPage({ viewport: { width: 1100, height: 620 } });
  const seen = new Set(), log = (m) => { if (!seen.has(m)) { seen.add(m); console.log(m); } };
  p.on('pageerror', (e) => log('[pageerror] ' + e.message + '\n' + (e.stack || '').split('\n').slice(1, 4).join('\n')));
  p.on('console', (m) => { if (m.type() === 'error') log('[error] ' + m.text()); });
  await p.goto(`http://127.0.0.1:${opt('port', 5200)}/${a[0]}`); await p.waitForFunction(() => window.__ready || ['intro', 'race'].includes(window.__game?.state), null, { timeout: 45000 });
  await p.evaluate(async (pace) => {
    const g = window.__game, F = await import('/src/sim/follow.ts'), { loopDelta } = await import('/src/core/math.ts');
    g.bot = 0; if (g.state === 'intro') g.skip();
    window.__raf = g.frame; g.frame = () => {}; window.__render = g.engine.render.bind(g.engine); g.engine.render = () => {};
    const duel = g.session.config.players.length > 1, map = duel ? [{ l: 'KeyA', r: 'KeyD', u: 'KeyW', d: 'KeyS' }, { l: 'ArrowLeft', r: 'ArrowRight', u: 'ArrowUp', d: 'ArrowDown' }] : [{ l: 'ArrowLeft', r: 'ArrowRight', u: 'ArrowUp', d: 'ArrowDown' }];
    const held = {}, key = (code, on) => { if (!!held[code] === on) return; held[code] = on; window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, key: code, bubbles: true })); };
    const M = (window.__m = { presses: 0, slide: 0, off: 0, hits: 0, walls: 0, trace: [], ring: [], laps: [], ms: [], pos: [], maxBeta: 0 });
    const s0 = g.session, me = () => g.session?.playerCar(0)?.st;
    s0.events.on('lap', (e) => { if (s0.cars[e.car].player >= 0) M.laps.push([s0.cars[e.car].player, +e.time.toFixed(2), e.valid]); });
    s0.events.on('collision', (e) => { if (e.a === me()?.id || e.b === me()?.id) { M.hits++; const o = s0.cars[e.a === me().id ? e.b : e.a]; M.ring.push(`HIT t${s0.time.toFixed(2)} f${e.force.toFixed(1)} ${o.driver.code} ${Math.round(o.speed * 3.6)}km/h ds${(o.s - me().s).toFixed(1)} dd${(o.d - me().d).toFixed(1)} ghost${s0.vehicles[o.id].ghost}`); } }); s0.events.on('wall', (e) => { if (e.car === me()?.id) { M.walls++; if (M.trace.length < 4) { const c = me(), cor = s0.track.corridor(c.s, c.d, [0, 0]); M.trace.push([...M.ring.slice(-6), `WALL t${s0.time.toFixed(2)} force ${e.force.toFixed(1)} s${c.s.toFixed(1)} d${c.d.toFixed(2)} u${c.u.toFixed(1)} v${c.v.toFixed(1)} yaw${c.relYaw.toFixed(2)} cor ${cor.map((q) => q.toFixed(1))} near ${s0.cars.filter((q) => q !== c && Math.hypot(q.x - c.x, q.z - c.z) < 9).map((q) => `${q.driver.code} d${q.d.toFixed(1)} ds${(q.s - c.s).toFixed(1)} ${Math.round(q.speed * 3.6)}km/h ${q.retired ? 'RET' : ''}`)}`].join(' | ')); } } });
    let acc = 0;
    window.__drive = (sec) => {
      for (let t = 0; t < sec; t += 1 / 60) { if (M.trace.length && !M.dumped) { M.dumped = 1; }
        const s = g.session; if (!s || g.state !== 'race') { for (const k in held) key(k, false); const t0 = performance.now(); g.tick(1 / 60); M.ms.push(performance.now() - t0); continue; }
        acc += 1 / 60;
        if (acc > 1 / 15) { acc = 0; map.forEach((K, i) => {
          const v = s.playerCar(i), c = v.st, tr = s.track; if (c.finished) return;
          if (s.phase !== 'race' && s.phase !== 'finished') { key(K.u, false); return; }
          let want = tr.vRef[tr.idx(c.s + c.u * 0.08)] * Math.sqrt(v.maxLat(50, s.weather.wetLine) / v.maxLat(50, 0)) * pace;
          for (const o of s.cars) if (o !== c && !o.retired) { const ds = loopDelta(o.s, c.s, tr.length); if (ds > 3 && ds < 45 && Math.abs(o.d - c.d) < 2) want = Math.min(want, Math.sqrt(Math.max(0, o.u * o.u + 24 * (ds - 6.8)))); }
          const st = F.steerToward(v, tr, (q) => tr.line[q], s.weather.wetLine), ped = F.pedalToward(v, want), cur = g.input.keySteer[i].value, e = st - cur;
          key(K.l, st > 0.12 && e > -0.06); key(K.r, st < -0.12 && e < 0.06); key(K.u, ped > 0.05); key(K.d, ped < -0.12);
        }); }
        const t0 = performance.now(); g.tick(1 / 60); M.ms.push(performance.now() - t0);
        const c = me(); if (c && s.phase === 'race') { if ((M.lu ?? 0) - c.u > 1.6 && (M.drops ??= []).length < 12) M.drops.push(`t${s.time.toFixed(2)} u${M.lu.toFixed(1)}→${c.u.toFixed(1)} v${c.v.toFixed(1)} r${c.r.toFixed(2)} s${c.s.toFixed(0)} d${c.d.toFixed(1)} y${c.y.toFixed(1)} yaw${c.relYaw.toFixed(2)} surf${c.surf.join('')} b${c.brake.toFixed(1)} t${c.throttle.toFixed(1)} st${g.input.keySteer[0].value.toFixed(1)} pit ${c.pit.phase} ghost${s.vehicles[c.id].ghost.toFixed(1)} keys ${Object.keys(held).filter((q) => held[q])}`); M.lu = c.u; } if (c && s.phase === 'race' && c.u > 12) { const beta = Math.abs(Math.atan2(c.v, c.u)) * 57.3; M.maxBeta = Math.max(M.maxBeta, beta); if (beta > 9) M.slide += 1 / 60; if ((M.k = (M.k ?? 0) + 1) % 15 === 0) { M.ring.push(`${s.time.toFixed(1)}s ${Math.round(c.speed * 3.6)}km/h s${Math.round(c.s)} d${c.d.toFixed(1)}/${s.track.line[c.ti].toFixed(1)} b${beta.toFixed(0)} st${g.input.keySteer[0].value.toFixed(1)} t${c.throttle.toFixed(0)}b${c.brake.toFixed(1)} yaw${c.relYaw.toFixed(2)}`); if (M.ring.length > 20) M.ring.shift(); } if (c.surf.filter((q) => q >= 2).length >= 3) M.off += 1 / 60; }
      }
      const c = me(); return c ? { state: g.state, t: +g.session.time.toFixed(1), kmh: Math.round(c.speed * 3.6), lap: c.lap, s: Math.round(c.s), pos: g.session.standings.find((q) => q.car === c.id)?.pos } : { state: g.state };
    };
  }, pace);
  const T0 = Date.now(); let n = 0;
  for (let t = 0; t < max; t += 5) {
    const r = await p.evaluate(() => window.__drive(5));
    if (t % 20 === 0 || r.state !== 'race' || (t > 12 && r.kmh < 12)) console.log(JSON.stringify(r));
    if (shots.some((q) => q >= t && q < t + 5)) { await p.evaluate(() => { const g = window.__game; g.engine.render = window.__render; g.tick(1 / 60); g.engine.render = () => {}; }); const f = `${a[1]}-${n++}.png`; await p.screenshot({ path: f }); console.log(f); }
    if (r.state === 'results' || Date.now() - T0 > 45000) break;
  }
  for (const l of await p.evaluate(() => window.__m.trace.slice(0, 1).concat(['DROPS | ' + (window.__m.drops ?? []).join(' | ')]))) console.log('WALL after: ' + l.split(' | ').join('\n   '));
  console.log(await p.evaluate(() => { const M = window.__m, q = M.ms.slice(60).sort((x, y) => x - y); return JSON.stringify({ laps: M.laps, slideSec: +M.slide.toFixed(2), maxBeta: +M.maxBeta.toFixed(1), offSec: +M.off.toFixed(2), hits: M.hits, walls: M.walls, jsMs: { avg: +(q.reduce((x, y) => x + y, 0) / q.length).toFixed(2), p95: +q[(q.length * 0.95) | 0].toFixed(2), p99: +q[(q.length * 0.99) | 0].toFixed(2), max: +q[q.length - 1].toFixed(1) } }); }));
  await b.close();
})().catch((e) => { console.log('FAILED', e.message); process.exit(1); });
