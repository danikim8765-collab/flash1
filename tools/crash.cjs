// Crashes a car in the real game, on purpose and always the same way, and photographs it.
//   node tools/crash.cjs <outDir> "<case>,<case>…" [--port 5200 --q medium --c marea --w 1280 --h 720 --dsf 1 --views close,chase --at 0.05,0.6,2 --mode gp --clean 1]
// A case is <what><strength>: front15, side8, rear20, corner12 (front corner), scrape2 (long rub), tail12 (nose into another car's tail), tbone15, rub4 (side by side), glance6; joined with + they hit the same car one after another.
// strength = closing speed in m/s. --at = seconds after the (last) impact. The game clock is stepped by hand, so slow software rendering does not change what happens.
const { chromium } = require('playwright'), fs = require('fs');
const a = process.argv.slice(2), opt = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a[i + 1]; };
/** runs inside the page */
function rig() {
  const g = window.__game, real = g.frame; g.frame = () => {}; void real;
  const s = () => g.session, me = () => s().playerCar(0), draw = g.engine.render.bind(g.engine), T = {};
  T.quiet = () => { g.engine.render = (v) => { for (const f of g.engine.beforeView) f(v[0].camera, v[0], 0); }; };
  T.loud = () => { g.engine.render = draw; };
  T.step = (sec, dt = 1 / 60) => { T.quiet(); for (let t = 0; t < sec - 1e-6; t += dt) { g.last = performance.now(); g.tick(dt); } T.loud(); };
  T.green = () => { if (g.state === 'intro') g.toGrid(); for (let k = 0; k < 1500 && s().phase !== 'race'; k++) s().update(1 / 60); T.away(); T.step(0.1); };
  /** everybody else far away and standing */
  T.away = (keep = -1) => { for (const v of s().vehicles) if (v !== me() && v.st.id !== keep) { v.place(s().track, (me().st.s + s().track.length / 2 + v.st.id * 14) % s().track.length, 0, 0); v.ghost = 1e9; v.st.retired = true; } };
  /** a straight piece of road with nothing special about it */
  T.spot = () => { const t = s().track; let best = 0, bs = 0; for (let i = 0; i < t.n; i += 5) { let k = 0; for (let j = -20; j < 60; j++) k = Math.max(k, Math.abs(t.kappa[(i + j + t.n) % t.n])); const q = i * t.ds; if (t.inPitRange(q, t.pit.s0 - 200, t.pit.s3 + 100)) continue; const r = 1 / (0.002 + k) - Math.abs(q - t.length * 0.3) * 0.02; if (r > best) { best = r; bs = q; } } return bs; };
  const put = (v, S, d, rel, u, w) => { const t = s().track; v.place(t, S, d, 0); const c = v.st; c.yaw += rel; c.u = u; c.v = w; c.r = 0; c.speed = Math.hypot(u, w); v.ghost = 0; v.hold = false; c.retired = false; v.locate(t); c.steerAngle = 0; };
  /** set the car up to hit; returns the seconds until it does */
  T.aim = (what, f, S, wall = 1) => {
    const t = s().track, v = me(), i = t.idx(S), W = wall > 0 ? t.wallL[i] : -t.wallR[i], H = Math.PI / 2; g.bot = 0; let other = null;
    const o = s().vehicles.find((q) => q !== v);
    if (what === 'front') put(v, S, W - wall * (2.8 + f * 0.1), wall * H, f, 0);
    else if (what === 'rear') put(v, S, W - wall * (2.8 + f * 0.1), -wall * H, -f, 0);
    else if (what === 'side') put(v, S, W - wall * (0.98 + f * 0.1), 0, 6, wall * f);
    else if (what === 'corner') put(v, S, W - wall * (2.2 + f * 0.1), wall * 0.6, f / Math.sin(0.6), 0);
    else if (what === 'reartail') put(v, S, W - wall * (2.2 + f * 0.1), -wall * 0.5, 14, wall * (f / Math.cos(0.5) + 14 * Math.tan(0.5)));
    else if (what === 'scrape') put(v, S, W - wall * (1.4 + f * 0.05), wall * f / 45, 45, 0);
    else {
      other = o; T.away(o.st.id); s().drivers[o.st.id] = null; o.ctl.throttle = o.ctl.brake = 0;
      if (what === 'tail') { put(o, S, 0, 0, 8, 0); put(v, S - 5.6 - f * 0.1, 0.25, 0, 8 + f, 0); }
      else if (what === 'hit') { put(v, S, 0, 0, 8, 0); put(o, S - 5.6 - f * 0.1, 0.25, 0, 8 + f, 0); }
      else if (what === 'tbone') { put(v, S, 0, 0, 0.5, 0); put(o, S + 0.3, -(4.2 + f * 0.1), H, f, 0); }
      else if (what === 'rub') { put(v, S, 0, 0, 30, 0); put(o, S + 0.8, 2.2 + f * 0.1, 0, 30, -f); }
      else if (what === 'glance') { put(o, S, 0, 0, 25, 0); put(v, S - 4.5 - f * 0.1, 1.7, 0, 25 + f, 0); }
    }
    return other;
  };
  T.log = [];
  T.hook = () => { const e = s().events; e.on('wall', (q) => { if (q.car === me().st.id) T.log.push(+q.force.toFixed(1)); }); e.on('collision', (q) => { if (q.a === me().st.id || q.b === me().st.id) T.log.push(+q.force.toFixed(1)); }); };
  /** run until something hits, then `after` more seconds */
  T.crash = (what, f, S, wall, after) => { T.aim(what, f, S, wall); T.rigs(); const n = T.log.length; let k = 0; T.quiet(); while (T.log.length === n && k++ < 240) { me().ctl.brake = 0; g.tick(1 / 120); } T.loud(); if (after) T.step(after); return { hit: T.log.slice(n), wing: +me().st.wingDamage.toFixed(2) }; };
  T.rigs = () => { g.rigs.forEach((r) => r.reset()); };
  const cam = g.views[0].camera.clone(); cam.near = 0.05; T.cam = cam;
  /** photograph car `id` from a point given in its own frame: left, up, forward */
  T.shoot = (id, l, u, f, tl = 0, tu = 0.45, tf = 0, fov = 34) => {
    const c = s().cars[id], sy = Math.sin(c.yaw), cy = Math.cos(c.yaw), P = (L, U, F) => [c.x + sy * F + cy * L, c.y + U, c.z + cy * F - sy * L];
    cam.position.set(...P(l, u, f)); const [x, y, z] = P(tl, tu, tf); const t = s().track, q = cam.position;
    // stay on the road side of the barriers, at the same distance from the car
    const g0 = { ...t.project(q.x, q.z, -1) }, far = Math.hypot(q.x - c.x, q.z - c.z), D = Math.min(Math.max(g0.d, -t.wallR[g0.i] + 0.7), t.wallL[g0.i] - 0.7);
    if (D !== g0.d) { const dd = D - c.d, along = Math.sqrt(Math.max(1, far * far - dd * dd)), way = Math.sign((q.x - c.x) * g0.tx + (q.z - c.z) * g0.tz) || 1; q.x = c.x + g0.lx * dd + g0.tx * way * along; q.z = c.z + g0.lz * dd + g0.tz * way * along; }
    q.y = Math.max(q.y, t.project(q.x, q.z, -1).y + 0.25);
    cam.up.set(0, 1, 0); cam.lookAt(x, y, z); cam.fov = fov; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const view = { camera: cam, rect: { x: 0, y: 0, w: 1, h: 1 }, focusCar: id, speed: 0, wetLens: 0, ownCar: 0 }, was = g.state, st = g.rigs[0].mode; g.rigs[0].mode = 'chase';
    draw([view], 1e-4); draw([view], 1e-4); g.rigs[0].mode = st; void was;
  };
  /** the damaged car alone in the middle of the road, to look at it from all sides */
  T.stage = (S) => { T.away(); const v = me(); v.place(s().track, S, 0, 0); v.ctl.throttle = 0; v.ctl.brake = 1; g.fx.clear(); T.step(0.4); };
  T.player = () => { draw(g.activeViews, 1e-4); };
  T.car = () => me().st.id;
  window.T = T; T.hook();
}
const VIEWS = { // left, up, forward | look at
  front: '3.4,1.5,6.2,0,.4,1.2,34', frontR: '-3.4,1.5,6.2,0,.4,1.2,34', nose: '2.3,1.3,5.2,0,.3,2.2,34', noseR: '-2.3,1.3,5.2,0,.3,2.2,34', left: '6.6,1.3,.6,0,.45,.2,34', right: '-6.6,1.3,.6,0,.45,.2,34', rear: '3.4,1.6,-5.8,0,.5,-1.0,34', rearR: '-3.4,1.6,-5.8,0,.5,-1.0,34', podL: '3.4,1.15,1.1,.3,.45,.1,34', podR: '-3.4,1.15,1.1,-.3,.45,.1,34', wingL: '2.2,1.0,4.6,.6,.15,2.5,34', wingR: '-2.2,1.0,4.6,-.6,.15,2.5,34', mirror: '1.9,1.15,2.2,.3,.7,.6,30', tail: '1.9,1.2,-4.6,0,.55,-1.9,34',
  top: '.6,6.5,-1,0,.3,.2,40', behind: '0,1.9,-6.4,0,.7,2,50', wide: '5,3.4,9,0,.3,-2,50', wideR: '-5,3.4,9,0,.3,-2,50',
};
(async () => {
  const dir = a[0], cases = a[1].split(','), at = opt('at', '0.9').split(',').map(Number), views = opt('views', 'front,chase').split(','); fs.mkdirSync(dir, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: +opt('w', 960), height: +opt('h', 540) }, deviceScaleFactor: +opt('dsf', 1) }); const seen = new Set();
  p.on('console', (m) => { const t = m.text(); if ((m.type() === 'error' || m.type() === 'warning') && !seen.has(t) && seen.size < 15) { seen.add(t); console.log(`[${m.type()}]`, t.slice(0, 900)); } });
  p.on('pageerror', (e) => { if (!seen.has(e.message) && seen.add(e.message)) console.log('[pageerror]', (e.stack || e.message).slice(0, 900)); });
  const t0 = Date.now(), T = () => ((Date.now() - t0) / 1000).toFixed(1) + 's', mode = opt('mode', 'gp');
  await p.goto(`http://127.0.0.1:${opt('port', 5200)}/?auto=${mode}&c=${opt('c', 'marea')}&w=${opt('sky', 'dry')}&cars=2&grid=1&laps=3&q=${opt('q', 'medium')}`, { waitUntil: 'load', timeout: 60000 });
  await p.waitForFunction("['intro','race'].includes(window.__game?.state)", null, { timeout: 100000, polling: 100 }); await p.evaluate(rig); await p.evaluate(() => { T.green(); document.getElementById('ui').style.visibility = 'hidden'; }); console.log('ready', T());
  const S0 = await p.evaluate(() => T.spot());
  for (const [n, name] of cases.entries()) {
    const S = S0 + (n % 5) * 14, hits = name.split('+').map((q) => q.match(/^([a-z]+)([\d.]+)(R?)$/)); const out = [];
    await p.evaluate(() => { const g = window.__game, v = g.session.playerCar(0); v.fitTyres(v.st.compound); for (const q of g.session.vehicles) q.fitTyres(q.st.compound); g.session.damage?.reset(); g.fx.clear(); T.away(); T.step(1 / 60); });
    for (const [k, h] of hits.entries()) out.push(await p.evaluate(([w, f, S, wall, last]) => T.crash(w, f, S, wall, last ? 0 : 1.2), [h[1], +h[2], S, h[3] ? -1 : 1, k === hits.length - 1]));
    let was = 0;
    for (const t of at) {
      await p.evaluate((d) => T.step(d), Math.max(0, t - was)); was = t;
      if (opt('clean')) await p.evaluate((s) => T.stage(s), S);
      for (const v of views) {
        if (v === 'chase') await p.evaluate(() => T.player()); else await p.evaluate((q) => T.shoot(T.car(), ...q), VIEWS[v].split(',').map(Number));
        await p.screenshot({ path: `${dir}/${name}-${v}-${t}.jpg`, type: 'jpeg', quality: 88, timeout: 60000 });
      }
    }
    console.log(name, JSON.stringify(out), JSON.stringify(await p.evaluate(() => window.__game.session.damage?.brief?.(T.car()) ?? null)), T());
  }
  const js = opt('eval'); if (js) console.log(JSON.stringify(await p.evaluate(js)));
  await b.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
