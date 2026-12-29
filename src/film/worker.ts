/** Runs the loading film on a thread of its own: the page may be as busy as it likes, the picture keeps moving. */
import latin from '../styles/fonts/archivo.woff2?url';
import korean from '../styles/fonts/ko.woff2?url';
import { FilmStage, type FilmCar, type FilmTick } from './film';
import type { FilmCall, FilmNews } from './index';

// the car's painter draws on canvases it asks the document for
const scope = self as unknown as { document?: unknown; fonts: FontFaceSet; requestAnimationFrame(f: (t: number) => void): number; postMessage(m: FilmNews): void; onmessage: ((e: MessageEvent<FilmCall>) => void) | null };
scope.document = { createElement: () => new OffscreenCanvas(1, 1), fonts: scope.fonts };
const say = (m: FilmNews) => scope.postMessage(m);

let film: FilmStage | null = null, gl: WebGL2RenderingContext | null = null, canvas: OffscreenCanvas | null = null, on = false, first = true, last = 0, sync: WebGLSync | null = null, sent = 0, done = 0, cost = 0, scale = 1, told = 0, w = 1280, h = 720, want: { circuit: string; cars: FilmCar[] } | null = null, force = false, wait: Extract<FilmCall, { t: 'play' }> | null = null, busy = false;
const tick: FilmTick = { kmh: 0, wet: 0, x: 0, shot: null, fire: -1, call: -1, door: -1, go: -1, view: 'launch' };
const fonts = Promise.all([['Flash Latin', latin, '75% 125%'], ['Flash Korean', korean, 'normal']].map(([n, u, stretch]) => { const f = new FontFace(n, `url(${u}) format('woff2')`, { weight: '400 900', stretch }); scope.fonts.add(f); return f.load(); })).catch(() => []);
const lettering = Promise.race([fonts, new Promise((r) => setTimeout(r, 1500))]);
const breathe = () => new Promise((r) => setTimeout(r, 0));

/** Is this machine good for a film? One stamp-sized picture without the extras wakes the driver (that takes the longest, and other things are done meanwhile), a second tells whether more is worth trying: only a quick machine is asked for the mirror in the floor, the shadows of the sun and smooth edges. The others do without, in a smaller picture; where even that would eat into the loading there is no film. */
let judged = false, woken = false;
function wake(lite: boolean) { woken = true; film!.lite = lite; film!.size(160, 90, true); film!.trial(); gl!.flush(); }
async function through() { const t = performance.now(), q = gl!.fenceSync(gl!.SYNC_GPU_COMMANDS_COMPLETE, 0)!; gl!.flush(); while (gl!.clientWaitSync(q, 0, 0) === gl!.TIMEOUT_EXPIRED && performance.now() - t < 1500) await new Promise((r) => setTimeout(r, 1)); gl!.deleteSync(q); }
async function judge(force: boolean) {
  if (judged || !film || !gl) return true; judged = true;
  const time = async () => { const t = performance.now(); film!.trial(); await through(); return performance.now() - t; };
  await through(); if ((await time()) < 14) { wake(false); await through(); if ((await time()) < 20) { fit(true); const ms = await time(); if (ms < 24) { if (ms > 13) { scale = 0.8; fit(); } return true; } } film.lite = true; }
  scale = 0.7; fit(true); if (force) return true;
  const ms = await time(); if (ms > 24) { scale = 0.6; fit(); } return ms <= 40;
}
/** Builds whatever was asked for last; a newer wish overtakes an older one. What needs no lettering is done while the fonts are still on their way. */
async function prepare() {
  if (busy || !film) return; busy = true;
  try {
    film.loadCar(); await breathe();
    for (;;) {
      while (want) { const q = want; want = null; film.place(q.circuit); await breathe(); if (want) continue; await lettering; film.paint(q.cars); await breathe(); film.furnish(); await breathe(); }
      while (!film.compiled()) await new Promise((r) => setTimeout(r, 12));
      if (!woken) { wake(true); await breathe(); } if (!want) break;
    }
    if (!(await judge(force))) { on = false; film = null; say({ t: 'no', why: 'too slow here' }); return; }
    if (!want) { say({ t: 'ready' }); if (wait) { const q = wait; wait = null; play(q); } }
  } catch (e) { say({ t: 'no', why: String(e) }); }
  busy = false; if (want) void prepare();
}
function play(q: Extract<FilmCall, { t: 'play' }>) { film!.start({ rain: q.rain, shot: q.shot, quick: q.quick, hint: q.hint, lead: (performance.now() - asked) / 1000 }); film!.progress = held; first = true; last = 0; if (!on) { on = true; last = 0; scope.requestAnimationFrame(frame); } }
let held = 0, asked = 0;
function frame(now: number) {
  if (!on || !film || !gl) return; scope.requestAnimationFrame(frame);
  // never more than one picture on its way: the graphics card belongs to the race that is being loaded
  if (sync) { const s = gl.clientWaitSync(sync, 0, 0); if (s === gl.TIMEOUT_EXPIRED && now - sent < 400) return; gl.deleteSync(sync); sync = null; cost += (now - sent - cost) * 0.2; done = now; if (cost > 26 && scale > 0.6) { scale *= 0.86; cost = 14; fit(); } }
  // too much for this machine even when small: most of the time belongs to the loading, a picture now and then to the film
  if (cost > 40 && now - done < cost * 2.5) return;
  const real = last ? (now - last) / 1000 : 1 / 60; last = now; film.step(Math.min(0.1, real), tick, Math.min(0.6, real)); film.draw(); sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); sent = now;
  if (first) { first = false; say({ t: 'first' }); }
  if (now - told > 60) { told = now; say({ t: 'tick', kmh: tick.kmh, wet: tick.wet, x: tick.x, fire: tick.fire, call: tick.call, door: tick.door, go: tick.go, shot: tick.shot && { ...tick.shot } }); }
}
function fit(anew = false) { if (!canvas || !film) return; const cap = { low: 960, medium: 1280, high: 1600 }[film.tier], k = Math.min(1, cap / w) * scale; canvas.width = Math.round(w * k); canvas.height = Math.round(h * k); film.size(canvas.width, canvas.height, anew); }

scope.onmessage = (e) => {
  const m = e.data;
  if (m.t === 'open') {
    canvas = m.canvas; force = m.force; w = m.w; h = m.h; gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' }) as WebGL2RenderingContext | null; if (!gl) { say({ t: 'no', why: 'webgl2' }); return; }
    canvas.addEventListener('webglcontextlost', () => { on = false; say({ t: 'no', why: 'lost' }); }); film = new FilmStage(gl, m.tier, m.tyre); fit();
  } else if (m.t === 'want') { want = m; void prepare(); }
  else if (m.t === 'play') { held = 0; asked = performance.now(); wait = m; if (film?.ready && !busy && !want) { wait = null; play(m); } }
  else if (m.t === 'size') { w = m.w; h = m.h; fit(); }
  else if (m.t === 'x') { held = Math.max(held, m.x); if (film && on) film.progress = m.x; }
  else if (m.t === 'stop') { on = false; wait = null; }
};
