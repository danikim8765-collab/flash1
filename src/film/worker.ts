/** Runs the loading film on a thread of its own: the page may be as busy as it likes, the picture keeps moving. */
import latin from '../styles/fonts/archivo.woff2?url';
import korean from '../styles/fonts/ko.woff2?url';
import { CHASE, FilmStage, type FilmCar, type FilmTick } from './film';
import type { FilmCall, FilmNews } from './index';

// the car's painter draws on canvases it asks the document for
const scope = self as unknown as { document?: unknown; fonts: FontFaceSet; requestAnimationFrame(f: (t: number) => void): number; postMessage(m: FilmNews): void; onmessage: ((e: MessageEvent<FilmCall>) => void) | null };
scope.document = { createElement: () => new OffscreenCanvas(1, 1), fonts: scope.fonts };
const say = (m: FilmNews) => scope.postMessage(m);

let film: FilmStage | null = null, gl: WebGL2RenderingContext | null = null, canvas: OffscreenCanvas | null = null, on = false, first = true, last = 0, sync: WebGLSync | null = null, sent = 0, done = 0, cost = 0, scale = 1, told = 0, w = 1280, h = 720, want: { circuit: string; cars: FilmCar[] } | null = null, force = false, wait: Extract<FilmCall, { t: 'play' }> | null = null, busy = false;
const tick: FilmTick = { act: 0, kmh: 0, x: 0, shot: { ...CHASE } };
const fonts = Promise.all([['Flash Latin', latin, '75% 125%'], ['Flash Korean', korean, 'normal']].map(([n, u, stretch]) => { const f = new FontFace(n, `url(${u}) format('woff2')`, { weight: '400 900', stretch }); scope.fonts.add(f); return f.load(); })).catch(() => []);
const breathe = () => new Promise((r) => setTimeout(r, 0));

/** Is this machine good for a film? Drawn once to wake the driver, once to be timed. Where it would eat into the loading there is none. */
let judged = false;
async function judge(force: boolean) {
  if (judged || !film || !gl) return true; judged = true; let ms = 0;
  for (let k = 0; k < 2; k++) { const t = performance.now(); film.trial(); const q = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)!; gl.flush(); while (gl.clientWaitSync(q, 0, 0) === gl.TIMEOUT_EXPIRED && performance.now() - t < 1500) await new Promise((r) => setTimeout(r, 1)); gl.deleteSync(q); ms = performance.now() - t; }
  if (ms > 45 && !force) return false; if (ms > 13) { scale = ms > 24 ? 0.62 : 0.8; fit(); } return true;
}
/** builds whatever was asked for last; a newer wish overtakes an older one */
async function prepare() {
  if (busy || !film) return; busy = true;
  try {
    await Promise.race([fonts, new Promise((r) => setTimeout(r, 700))]); film.loadCar(); await breathe();
    while (want) { const q = want; want = null; film.place(q.circuit); await breathe(); if (want) continue; film.paint(q.cars); await breathe(); }
    while (!film.compiled()) await new Promise((r) => setTimeout(r, 12));
    if (!(await judge(force))) { on = false; film = null; say({ t: 'no', why: 'too slow here' }); return; }
    if (!want) { say({ t: 'ready' }); if (wait) { const q = wait; wait = null; play(q); } }
  } catch (e) { say({ t: 'no', why: String(e) }); }
  busy = false; if (want) void prepare();
}
function play(q: Extract<FilmCall, { t: 'play' }>) { film!.start({ rain: q.rain, shot: q.shot, quick: q.quick }); film!.progress = held; first = true; last = 0; if (!on) { on = true; last = 0; scope.requestAnimationFrame(frame); } }
let held = 0;
function frame(now: number) {
  if (!on || !film || !gl) return; scope.requestAnimationFrame(frame);
  // never more than one picture on its way: the graphics card belongs to the race that is being loaded
  if (sync) { const s = gl.clientWaitSync(sync, 0, 0); if (s === gl.TIMEOUT_EXPIRED && now - sent < 400) return; gl.deleteSync(sync); sync = null; cost += (now - sent - cost) * 0.2; done = now; if (cost > 26 && scale > 0.6) { scale *= 0.86; cost = 14; fit(); } }
  // too much for this machine even when small: most of the time belongs to the loading, a picture now and then to the film
  if (cost > 40 && now - done < cost * 2.5) return;
  const real = last ? (now - last) / 1000 : 1 / 60; last = now; film.step(Math.min(0.1, real), tick, Math.min(0.6, real)); film.draw(); sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); sent = now;
  if (first) { first = false; say({ t: 'first' }); }
  if (now - told > 60) { told = now; say({ t: 'tick', act: tick.act, kmh: tick.kmh, x: tick.x, shot: { ...tick.shot } }); }
}
function fit() { if (!canvas || !film) return; const cap = { low: 960, medium: 1280, high: 1600 }[film.tier], k = Math.min(1, cap / w) * scale; canvas.width = Math.round(w * k); canvas.height = Math.round(h * k); film.size(canvas.width, canvas.height); }

scope.onmessage = (e) => {
  const m = e.data;
  if (m.t === 'open') {
    canvas = m.canvas; force = m.force; w = m.w; h = m.h; gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' }) as WebGL2RenderingContext | null; if (!gl) { say({ t: 'no', why: 'webgl2' }); return; }
    canvas.addEventListener('webglcontextlost', () => { on = false; say({ t: 'no', why: 'lost' }); }); film = new FilmStage(gl, m.tier); fit();
  } else if (m.t === 'want') { want = m; void prepare(); }
  else if (m.t === 'play') { held = 0; wait = m; if (film?.ready && !busy && !want) { wait = null; play(m); } }
  else if (m.t === 'size') { w = m.w; h = m.h; fit(); }
  else if (m.t === 'x') { held = Math.max(held, m.x); if (film && on) film.progress = m.x; }
  else if (m.t === 'stop') { on = false; wait = null; }
};
