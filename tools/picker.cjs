/**
 * Checks the page on which every mode picks its circuit (src/ui/circuits.ts), in the browser, with real keys, a real mouse and a pretended gamepad.
 *   npx vite --port 5200 &   node tools/picker.cjs [--port 5200] [--out dir for pictures]
 * Five browsers work side by side, well under a minute. Ends with 1 if anything is wrong.
 */
const { chromium } = require('playwright'), fs = require('fs'); const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const HOME = `http://127.0.0.1:${arg('port', '5200')}`, OUT = arg('out', ''); if (OUT) fs.mkdirSync(OUT, { recursive: true });
let bad = 0; const check = (what, ok, more = '') => { if (!ok) bad++; console.log((ok ? '  ok   ' : ' WRONG ') + what + (ok || more === '' ? '' : '  ' + JSON.stringify(more))); };
const PROFILE = { way: true, v: 2, done: { race: 1, duel: 1, tt: 1 }, circuit: 'beodeul', ttCircuit: 'beodeul', practice: { circuit: 'beodeul', weather: 'dry' }, duel: { circuit: 'beodeul', laps: 3, weather: 'dry', ai: 8 } };
const MODES = [
  { name: '그랑프리', way: ['그랑프리', '.card--len'], setup: 'gp', of: (p) => p.circuit, up: 'lengths' }, { name: '타임 어택', way: ['타임 어택'], setup: 'timetrial', of: (p) => p.ttCircuit, up: 'main' },
  { name: '2인 대결', way: ['2인 대결'], setup: 'duel', of: (p) => p.duel.circuit, up: 'main' }, { name: '자유 연습', way: ['라이센스', '[aria-label="자유 연습"]'], setup: 'practice', of: (p) => p.practice.circuit, up: 'school' },
];
async function browser(size = { width: 1280, height: 720 }) {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio'] }), p = await b.newPage({ viewport: size });
  p.on('pageerror', (e) => check('no error in the page', false, e.message)); return { b, p };
}
async function game() {
  const { b, p } = await browser(); await p.goto(HOME + '/?q=low'); await p.evaluate((s) => localStorage.setItem('flash-one/ui', JSON.stringify(s)), PROFILE); await p.reload();
  await p.waitForFunction(() => window.__game?.ui?.page && __game.showroom?.room, null, { timeout: 120000 });
  const id = () => p.evaluate(() => __game.ui.page), on = async (want, what) => { const ok = await p.waitForFunction((w) => __game.ui.page === w, want, { timeout: 6000 }).then(() => true, () => false); check(what, ok, await id()); await p.waitForTimeout(260); if (!ok) throw Error('stopped: ' + what); };
  const at = () => p.evaluate(() => document.activeElement?.dataset?.id ?? document.activeElement?.getAttribute('aria-label')), name = () => p.evaluate(() => document.querySelector('.pick .brf__n')?.textContent), prof = () => p.evaluate(() => JSON.parse(JSON.stringify(__game.ui.profile)));
  const main = async () => { await p.evaluate(() => __game.ui.showMenu('main')); await p.waitForTimeout(300); }, focus = (sel) => p.evaluate((s) => { const e = document.querySelector(`.scr:not(.leaving) ${s}`); e.focus(); return !!e; }, sel);
  return { b, p, id, on, at, name, prof, main, focus };
}
/** every mode with nothing but the keyboard: in, along the cards, on to the set-up, and all the way back */
async function keys(modes) {
  const { b, p, on, at, name, prof, main, focus } = await game(), key = async (...k) => { for (const q of k) { await p.keyboard.press(q); await p.waitForTimeout(150); } };
  for (const m of modes) {
    await main(); const [tile, ...rest] = m.way; await focus(`[aria-label="${tile}"]`); await key('Enter'); for (const s of rest) { await p.waitForTimeout(400); await focus(s); await key('Enter'); }
    await on('circuits', `${m.name}: leads to the circuits`); check(`${m.name}: starts at the last one`, (await at()) === 'beodeul', await at());
    await key('ArrowRight', 'ArrowRight'); check(`${m.name}: right, right`, (await at()) === 'hanbit' && (await name()) === '한빛 시티', [await at(), await name()]);
    await key('ArrowUp'); check(`${m.name}: up to the real ones`, (await at()) === 'monza', await at()); await key('KeyA'); check(`${m.name}: A goes left`, (await at()) === 'silverstone', await at());
    await key('Enter'); await on(m.setup, `${m.name}: Enter goes on to the set-up`); check(`${m.name}: with that circuit`, m.of(await prof()) === 'silverstone', m.of(await prof())); check(`${m.name}: the set-up names it`, (await p.evaluate(() => document.querySelector('.scr:not(.leaving)').textContent)).includes('라크스톤'));
    // the row on the set-up page: arrows turn to the next one, Enter shows the pictures
    await focus('.opt[aria-label="서킷"], .scr:not(.leaving) .opt[aria-label="장소"]'); await key('ArrowRight'); const next = m.of(await prof()); check(`${m.name}: the arrows of the set-up still turn`, next === 'monza', next);
    await key('Enter'); await on('circuits', `${m.name}: Enter on the row shows the pictures`); check(`${m.name}: at the one that was set`, (await at()) === 'monza', await at());
    await key('ArrowLeft', 'Escape'); await on(m.up, `${m.name}: Esc goes back`); check(`${m.name}: looking around changes nothing`, m.of(await prof()) === 'monza', m.of(await prof()));
  }
  await b.close();
}
async function mouseAndPad() {
  const { b, p, on, at, name, prof, main, focus } = await game();
  // ── mouse
  await main(); await p.click('[aria-label="타임 어택"]'); await on('circuits', 'mouse: a click on the tile leads to the circuits'); await p.waitForTimeout(700);
  for (const [id, ko] of [['spa', '발파뉴'], ['sarab', '사라브'], ['silverstone', '라크스톤']]) { await p.hover(`.pick [data-id="${id}"]`); await p.waitForTimeout(120); check(`mouse: pointing at ${id} shows it`, (await at()) === id && (await name()) === ko, [await at(), await name()]); }
  if (OUT) { await p.waitForTimeout(900); await p.screenshot({ path: OUT + '/mouse.png' }); }
  await p.click('.pick [data-id="eisental"]'); await on('timetrial', 'mouse: a click goes on to the set-up'); check('mouse: with that circuit', (await prof()).ttCircuit === 'eisental', (await prof()).ttCircuit);
  await p.click('.opt[aria-label="서킷"] .opt__k'); await on('circuits', 'mouse: a click on the row shows the pictures');
  // ── gamepad, the way the game reads it: standard layout, polled every frame
  await p.evaluate(() => { const B = () => ({ pressed: false, touched: false, value: 0 }), pad = { id: 'pad (STANDARD GAMEPAD)', index: 0, connected: true, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, B) }; window.__pad = pad; navigator.getGamepads = () => [pad, null, null, null]; window.dispatchEvent(new Event('gamepadconnected')); });
  const press = async (i) => { await p.evaluate((i) => { const q = __pad.buttons[i]; q.pressed = true; q.value = 1; __pad.timestamp++; }, i); await p.waitForTimeout(130); await p.evaluate((i) => { const q = __pad.buttons[i]; q.pressed = false; q.value = 0; __pad.timestamp++; }, i); await p.waitForTimeout(170); };
  await main(); await focus('[aria-label="2인 대결"]'); await press(0); await on('circuits', 'gamepad: A on the tile leads to the circuits'); check('gamepad: the hints show its buttons', await p.evaluate(() => getComputedStyle(document.querySelector('.pick .hint__p')).display !== 'none'));
  await press(15); check('gamepad: right', (await at()) === 'marea', await at()); await press(12); check('gamepad: up', (await at()) === 'silverstone', await at()); await press(13); check('gamepad: down', (await at()) === 'marea', await at()); await press(14); check('gamepad: left', (await at()) === 'beodeul', await at());
  await press(12); await press(0); await on('duel', 'gamepad: A goes on to the set-up'); check('gamepad: with that circuit', (await prof()).duel.circuit === 'spa', (await prof()).duel.circuit); await press(1); await on('circuits', 'gamepad: B goes back to the circuits'); await press(1); await on('main', 'gamepad: and B once more to the start');
  await b.close();
}
/** what does not fit, lies over something else or cannot be read */
const LAYOUT = () => {
  const box = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; }, hit = (a, b) => a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1, q = (s) => [...document.querySelectorAll('.pick ' + s)], bad = [];
  const parts = { title: q('.scr__title'), facts: q('.brf__f'), name: q('.brf__n'), line: q('.brf__g'), figures: q('.brf__p'), rows: q('.pick__row'), hints: q('.hints') }, own = Object.entries(parts).flatMap(([k, v]) => v.map((e, i) => [k + (i || ''), e]));
  for (const [k, e] of own) { const r = box(e); if (r.l < 0 || r.t < 0 || r.b > innerHeight || (r.r > innerWidth + 1 && !k.startsWith('rows'))) bad.push(k + ' is cut off'); }
  for (let i = 0; i < own.length; i++) for (let j = i + 1; j < own.length; j++) if (hit(box(own[i][1]), box(own[j][1]))) bad.push(own[i][0] + ' and ' + own[j][0] + ' overlap');
  const map = q('.pick__map')[0], m = box(map); if (getComputedStyle(map).display !== 'none') { if (m.r > innerWidth || m.t < 0) bad.push('the map is cut off'); for (const k of ['title', 'name', 'line', 'figures', 'rows']) if (parts[k].some((e) => hit(k === 'rows' ? box(e.querySelector('.pick__in')) : box(e), m))) bad.push(`the map lies on ${k}`); }
  for (const c of q('.card')) if (c.querySelector('.card__n').scrollWidth > c.querySelector('.card__n').clientWidth + 1) bad.push('name cut: ' + c.dataset.id);
  const f = box(document.activeElement); if (f.l < 0 || f.r > innerWidth) bad.push('the chosen card is not on the screen'); const small = Math.min(...q('.card__n, .prz__k, .hint__t, .brf__f').map((e) => parseFloat(getComputedStyle(e).fontSize))); if (small < 9) bad.push('letters of ' + small + ' px'); return bad;
};
async function picker() {
  const { b, p } = await browser(), open = async (q) => { await p.goto(`${HOME}/dev/ui.html?screen=circuits&${q}`); await p.waitForFunction(() => window.ui?.page === 'circuits', null, { timeout: 20000 }); await p.waitForTimeout(650); }, count = () => p.evaluate(() => document.querySelectorAll('.pick .card').length); return { b, p, open, count };
}
async function sizes(list) {
  const { b, p, open } = await picker();
  for (const [w, h] of list) for (const q of ['c=marea', 'c=marea&m=practice', 'c=new2&new=4', 'c=new12&new=12']) {
    if (q.includes('new') && w !== 1024 && w !== 1366) continue; await p.setViewportSize({ width: w, height: h }); await open(q); const wrong = await p.evaluate(LAYOUT); check(`${w}×${h} ${q}: everything fits`, !wrong.length, wrong); if (OUT) await p.screenshot({ path: `${OUT}/${w}x${h}-${q.replace(/\W+/g, '-')}.png` });
  }
  await b.close();
}
/** circuits nobody has written about, photographed or drawn a map of */
async function fresh() {
  const { b, p, open, count } = await picker(); await open('c=marea&m=practice'); const nine = await count(); await open('c=spa'); const eight = await count(); check('the practice ground is only offered where one practises', nine === eight + 1, [eight, nine]);
  await open('c=new1&new=2&norec'); check('two new circuits, two more cards', (await count()) === eight + 2, await count()); await p.waitForTimeout(1800);
  const seen = await p.evaluate(() => ({ rows: [...document.querySelectorAll('.pick__row')].map((r) => [...r.querySelectorAll('.card')].map((c) => c.dataset.id).filter((x) => x.startsWith('new')).join()), name: document.querySelector('.brf__n').textContent, km: document.querySelector('.brf__p .prz__t').textContent, broken: [...document.querySelectorAll('.pick img')].filter((i) => i.complete && !i.naturalWidth).length, big: !!document.querySelector('.pick__none .map__road'), card: !!document.querySelector('[data-id="new1"] .map__road') }));
  check('each under its own heading', seen.rows.join('|') === 'new1|new2', seen.rows); check('without a picture: its outline, its length and no broken picture', seen.big && seen.card && !seen.broken && /^\d\.\d{3}km$/.test(seen.km), seen);
  // ── a picture that cannot be loaded: the server answers with an error, or with a page instead of a picture
  await p.route('**/stills/at-monza*', (r) => r.fulfill({ status: 404, body: '' })); await p.route('**/stills/at-spa*', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html>' })); await open('c=monza'); await p.waitForTimeout(500);
  check('a lost picture leaves no hole', await p.evaluate(() => !!document.querySelector('.pick__none .map__road') && document.querySelectorAll('.card .pick__o').length === 2 && ![...document.querySelectorAll('.pick img')].some((i) => i.complete && !i.naturalWidth))); if (OUT) await p.screenshot({ path: OUT + '/no-picture.png' });
  await p.unroute('**/stills/at-spa*'); await p.route('**/stills/at-marea.webp', (r) => r.fulfill({ status: 404, body: '' })); await open('c=marea'); check('only the large one is lost: the small one stands in', await p.evaluate(() => document.querySelector('.pick .scene__d .scene__i')?.src.endsWith('at-marea-s.webp') && !document.querySelector('.pick--plain')));
  await b.close();
}
(async () => {
  const t0 = Date.now(), jobs = [keys(MODES.slice(0, 2)), keys(MODES.slice(2)), mouseAndPad(), sizes([[1024, 600], [1280, 600], [1280, 720], [1366, 650]]), sizes([[1440, 780], [1920, 1080], [2560, 1080], [1024, 768]]).then(fresh)].map((j, i) => j.finally(() => console.log(`-- part ${i + 1} took ${((Date.now() - t0) / 1000).toFixed(0)}s`))); for (const j of await Promise.allSettled(jobs)) if (j.status === 'rejected') check('the check itself ran to its end', false, j.reason?.message?.split('\n')[0]);
  console.log(bad ? `${bad} wrong` : 'all right', ((Date.now() - t0) / 1000).toFixed(0) + 's'); process.exit(bad ? 1 : 0);
})();
