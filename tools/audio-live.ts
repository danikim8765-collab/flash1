/** Drives the real AudioEngine in Chromium through a whole session and through every bad situation: it must never throw. */
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const url = process.argv[2] ?? 'http://127.0.0.1:5205/dev/audio.html';
const only = process.argv[3];
const cases: Record<string, { args?: string[]; init?: string }> = {
  normal: { args: ['--autoplay-policy=no-user-gesture-required'] },
  // note: Playwright's evaluate counts as a user gesture, so this does not prove the blocked state itself
  'default autoplay policy': { args: ['--autoplay-policy=document-user-activation-required'] },
  'no worker': { args: ['--autoplay-policy=no-user-gesture-required'], init: 'delete window.Worker;' },
  'broken worker': { args: ['--autoplay-policy=no-user-gesture-required'], init: 'window.Worker = class { constructor() { setTimeout(() => this.onerror?.({ preventDefault() {} }), 50); } terminate() {} };' },
  'no Web Audio': { init: 'delete window.AudioContext; delete window.webkitAudioContext;' },
  'no speech': { args: ['--autoplay-policy=no-user-gesture-required'], init: "Object.defineProperty(window, 'speechSynthesis', { value: undefined }); delete window.SpeechSynthesisUtterance;" },
};
// listen in on whatever reaches the speakers
const tap = `(() => { if (!window.AudioContext) return; const c = AudioNode.prototype.connect; AudioNode.prototype.connect = function (d, ...a) { if (d === this.context.destination && !window.__an && this.context instanceof AudioContext) { window.__an = this.context.createAnalyser(); __an.fftSize = 8192; c.call(this, window.__an); } return c.call(this, d, ...a); };
window.level = () => { if (!window.__an) return -200; const x = new Float32Array(8192); __an.getFloatTimeDomainData(x); let s = 0; for (const v of x) s += v * v; return +(10 * Math.log10(s / 8192 + 1e-20)).toFixed(1); }; })(); window.level ??= () => -200;`;
let bad = 0;
for (const [name, k] of Object.entries(cases)) {
  if (only && name !== only) continue;
  const b = await chromium.launch({ args: ['--mute-audio', ...(k.args ?? [])] }), p = await b.newPage(), errs: string[] = [];
  p.on('pageerror', (e: Error) => errs.push(e.message)); p.on('console', (m: { type(): string; text(): string }) => { if (m.type() === 'error' || /audio/.test(m.text())) errs.push(m.text().slice(0, 300)); });
  await p.addInitScript(`${k.init ?? ''};${tap}`); await p.goto(url); await p.waitForFunction('window.__ready === true');
  const ev = (s: string) => p.evaluate(s), wait = (ms: number) => p.waitForTimeout(ms), line: string[] = [];
  const see = async (what: string) => line.push(`${what} ${await ev('level()')} dB`);
  const t0 = Date.now(); await ev('engine.unlock()'); line.push(`unlock ${Date.now() - t0} ms`);
  await ev("engine.music('menu'); engine.ui('select')"); await wait(3000); await see('menu');
  await ev('begin({ cars: 20 }, 22)'); await wait(3500); await see('race'); line.push(JSON.stringify(await ev('engine.debug')));
  await ev('engine.setPaused(true)'); await wait(700); await see('paused'); await ev("engine.ui('back')"); await ev('engine.setPaused(false)'); await wait(700); await see('resumed');
  const hide = (h: boolean) => ev(`Object.defineProperty(document, 'hidden', { value: ${h}, configurable: true }); document.dispatchEvent(new Event('visibilitychange'))`);
  await hide(true); await wait(800); line.push(`hidden: context ${(await ev('engine.debug') as { state: string }).state}`); await hide(false); await wait(900); await see(`visible again (${(await ev('engine.debug') as { state: string }).state})`);
  await ev("settings_ = { ...lab.settings, radioVoice: true, master: 0.5 }; engine.applySettings(settings_); live_().events.emit('radio', { player: 0, text: '타이어 관리 잘하고 있어 👍', tone: 'good' }); live_().events.emit('radio', { player: 0, text: '비 온다', tone: 'warn' });"); await wait(600);
  await ev('begin({ cars: 20, weather: "storm" }); begin({ cars: 1 }); begin({ cars: 20 })'); await wait(900); await see('restarted');
  await ev("engine.stopRace(); engine.music('results')"); await wait(1500); await see('results'); await ev("engine.music('none'); engine.stopRace(); engine.update(0.016, [])"); await wait(1500); await see('off'); line.push(JSON.stringify(await ev('engine.debug')));
  console.log(`\n■ ${name}\n   ${line.join('\n   ')}\n   ${errs.length ? 'ERRORS ' + errs.join(' | ') : 'no errors'}`); if (errs.length) bad++;
  await b.close();
}
process.exit(bad ? 1 : 0);
