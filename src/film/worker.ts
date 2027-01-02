/** Runs the loading film on a thread of its own: the page may be as busy as it likes, the picture keeps moving. */
import latin from '../styles/fonts/archivo.woff2?url';
import korean from '../styles/fonts/ko.woff2?url';
import { Pacer } from '../core/pacer';
import { FilmStage, type FilmCar, type FilmTick } from './film';
import type { FilmCall, FilmNews } from './index';

// the car's painter draws on canvases it asks the document for
const scope = self as unknown as { document?: unknown; fonts: FontFaceSet; requestAnimationFrame(f: (t: number) => void): number; postMessage(m: FilmNews): void; onmessage: ((e: MessageEvent<FilmCall>) => void) | null };
scope.document = { createElement: () => new OffscreenCanvas(1, 1), fonts: scope.fonts };
const say = (m: FilmNews) => scope.postMessage(m);

let film: FilmStage | null = null, gl: WebGL2RenderingContext | null = null, canvas: OffscreenCanvas | null = null, on = false, first = true, last = 0, sync: WebGLSync | null = null, sent = 0, scale = 1, told = 0, w = 1280, h = 720, want: { circuit: string; cars: FilmCar[] } | null = null, force = false, wait: Extract<FilmCall, { t: 'play' }> | null = null, busy = false;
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
  await through(); const stamp = await time();
  if (stamp < 14) { wake(false); await through(); if ((await time()) < 20) { fit(true); const ms = await time(); if (ms < 24) { if (ms > 13) { scale = 0.8; fit(); } return true; } } film.lite = true; }
  // If even 160x90 misses the budget, start with the cheapest targets.
  // Still require the normal admission test on the actual picture.
  film.economy = stamp > 40;
  scale = film.economy ? 0.375 : 0.7; fit(true); if (force) return true;
  const ms = await time(); if (ms > 24 && !film.economy) { scale = 0.6; fit(); } return ms <= 40;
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
function play(q: Extract<FilmCall, { t: 'play' }>) { film!.start({ rain: q.rain, shot: q.shot, quick: q.quick, hint: q.hint, lead: (performance.now() - asked) / 1000 }); film!.progress = held; exited = false; late = resume = 0; first = true; last = 0; if (!on) { on = true; last = 0; scope.requestAnimationFrame(frame); } }
let held = 0, asked = 0;
// Count late pictures, not animation callbacks. Two or three misses warrant a
// cheaper picture; a single long upload should not spoil the rest of the film.
let late = 0, resume = 0, exited = false;
function adapt(stage: FilmStage, now: number) {
  const ms = now - sent;
  // A driver that takes over a second for even a lite frame needs the
  // smallest targets immediately. Leave the race a turn before trying again.
  if (ms > 1000 && stage.lite) {
    if (scale > 0.375) { stage.economy = true; scale = 0.375; fit(true); }
    resume = now + Math.min(2500, ms * 1.5); late = 0; return;
  }
  late = Math.max(0, late + (ms < 25 ? -1 : ms >= 45 ? 2 : 1));
  if (late < 3) return;
  // Only step down during this load. Rebuild targets after the fence, so the
  // mirror, MSAA and sun shadows really go away even on a high-tier device.
  if (!stage.lite) { stage.lite = true; scale = 0.7; }
  else if (!stage.economy) { stage.economy = true; scale = 0.5; }
  else if (scale > 0.375) scale = 0.375;
  else {
    // At the floor leave time for the race on severely overloaded devices.
    // This pause must never be included in the next fence measurement.
    late = 3;
    if (ms >= 50) resume = now + Math.min(100, ms);
    return;
  }
  late = 0; fit(true);
}
/** a fast screen does not get more pictures than a slow one: the race is being built at the same time */
const pacer = new Pacer();
function frame(now: number) {
  if (!on || !film || !gl) return; scope.requestAnimationFrame(frame); const due = pacer.due(now);
  // Never queue another picture behind a pending one, however long an upload takes.
  if (sync) {
    const status = gl.clientWaitSync(sync, 0, 0);
    if (status === gl.TIMEOUT_EXPIRED) return;
    gl.deleteSync(sync); sync = null;
    if (status === gl.WAIT_FAILED) { on = false; say({ t: 'no', why: 'fence failed' }); return; }
    // Hand off only after the GPU has finished the shot with the car straight.
    if (!exited && film.out && tick.shot) { exited = true; say({ t: 'out', shot: tick.shot }); }
    if (held < 1) adapt(film, now);
  }
  if (!due || (held < 1 && now < resume)) return; pacer.took(now, true);
  // Once ready, run through the remaining cues without the loading-time pauses.
  const pace = held >= 1 && !exited ? (tick.go < 0 ? 1.8 : 1.3) : 1;
  const real = last ? (now - last) * pace / 1000 : 1 / 60; last = now;
  if (pace > 1) {
    // A slow last upload can span most of the turn. Keep the car on the
    // same clock as the cues, with short integration steps through the skid.
    let left = Math.min(real, 0.6);
    while (left > 0.1) { film.step(0.1, tick); left -= 0.1; }
    film.step(left, tick);
  } else film.step(Math.min(0.1, real), tick, Math.min(0.6, real));
  film.draw(); sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!sync) { on = false; say({ t: 'no', why: 'missing fence' }); return; }
  gl.flush(); sent = now;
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
