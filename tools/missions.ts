/**
 * How hard is a mission really? Somebody new, somebody after an evening, and somebody good try each one a few times.
 *   npx tsx tools/missions.ts [--m clean,launch] [--p first,some,good,best] [--n 4] [--v 1]
 */
import { MISSIONS, MissionRun, showScore, scoreOf } from '../src/sim/mission';
import { RaceSession } from '../src/sim/session';
import { defaultPlayer, missionConfig } from '../src/sim/setup';
import { PRESET } from '../src/ui/settings';
import { Rng, loopDelta } from '../src/core/math';
import { emptyControls } from '../src/core/types';
import { raceLines } from '../src/sim/ai/lines';
import { pedalToward, steerToward } from '../src/sim/follow';
import { trackOf } from './ai-recorder';
import { Novice, SKILL } from './novice';

const arg = (k: string, d: string) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
/** the never-played one from tools/novice.ts, and people who hold the line and pass on the open side: how much of the grip they dare to use */
const PACE: Record<string, number> = { some: 0.8, good: 0.9, best: 0.965 };
class Racer {
  private off = 0; private boost = false; private wob = 0; private lost = 0; private rng: Rng;
  constructor(private pace: number, seed: number) { this.rng = new Rng(seed * 131 + 7); }
  step(s: RaceSession, dt: number) {
    const v = s.playerCar(0)!, c = v.st, t = s.track, L = t.length, go = s.phase === 'race' || s.phase === 'finished'; if (!go) { s.setControls(0, { ...emptyControls(), throttle: 0 }); return; }
    this.lost = c.speed < 5 && s.time > 6 && c.pit.phase === 'none' ? this.lost + dt : 0; if (this.lost > 2) { this.lost = 0; this.off = 0; s.resetCar(c.id); }
    if (this.rng.next() < dt / 2) this.wob = (this.rng.next() * 2 - 1) * (1 - this.pace) * 0.5;
    const rl = raceLines(t), g = (v.maxLat(50, s.weather.wetLine) / (1.78 * (9.81 + (2.4 * 2500) / 790))) * (this.pace + this.wob); let want = rl.speed(t.idx(c.s + c.u * 0.06), 0, g), near = 99, to = 0;
    for (const o of s.cars) if (o !== c && !o.retired) {
      const ds = loopDelta(o.s, c.s, L); if (ds < -5 || ds > 60) continue; const dd = o.d - t.line[c.ti];
      if (ds < near && Math.abs(dd) < 3.2 && (o.u < c.u + 3 || ds < 6)) { near = ds; const hw = t.hw[t.idx(c.s + 20)] - 1.5, a = o.d - 3, b = o.d + 3; to = (Math.abs(a - c.d) < Math.abs(b - c.d) ? (a > -hw ? a : b) : b < hw ? b : a) - t.line[c.ti]; }
      if (ds > 3 && ds < 45 && Math.abs(o.d - c.d) < 1.9) want = Math.min(want, Math.sqrt(Math.max(0, o.u * o.u + 26 * (ds - 6.5))));
    }
    this.off += Math.max(-4.5 * dt, Math.min(4.5 * dt, (near < 99 ? to : 0) - this.off));
    const p = pedalToward(v, want), far = t.vRef[t.idx(c.s + c.u * 1.3)] > c.u + 6; this.boost = p > 0.9 && far && c.battery > (this.boost ? 0.02 : 0.3) && c.u > 20;
    s.setControls(0, { ...emptyControls(), steer: steerToward(v, t, (i) => Math.max(1.4 - t.hw[i], Math.min(t.hw[i] - 1.4, t.line[i] + this.off)), s.weather.wetLine), throttle: Math.max(0, p), brake: Math.max(0, -p), boost: this.boost, drs: c.drsAllowed });
  }
}
const only = arg('m', '').split(',').filter(Boolean), people = arg('p', 'first,some,good,best').split(','), n = +arg('n', '4');
for (const m of MISSIONS) {
  if (only.length && !only.includes(m.id)) continue;
  const track = trackOf(m.circuitId); let line = m.id.padEnd(9);
  for (const p of people) {
    let got = ''; const figures: string[] = [];
    for (let seed = 1; seed <= n; seed++) {
      const me = { ...defaultPlayer(), assists: { ...PRESET[p === 'first' ? 0 : 1].a, ...(p === 'first' ? {} : { autoGas: false }) } }, s = new RaceSession(track, missionConfig(m, me)), run = new MissionRun(s, m), bot = p === 'first' ? new Novice(0, SKILL[p], seed, 0, m.id === 'battery') : new Racer(PACE[p], seed), dt = 1 / 120;
      s.beginStart(); let pit = false;
      for (let i = 0; i < 120 * 600 && !run.result; i++) {
        const c = run.car;
        if (m.id === 'pit' && !pit && c.lap === 0 && c.dist > track.length * 0.5) { pit = true; s.requestPit(c.id, true); }
        if (m.weather === 'dynamic' && c.pit.phase === 'none' && c.lap >= 0 && s.weather.wetLine > (p === 'best' ? 0.13 : p === 'good' ? 0.17 : 0.24) && c.compound === 'S') s.requestPit(c.id, true);
        bot.step(s, dt); s.step(dt); if (arg('v', '0') === '2' && i % 360 === 0) console.log(run.time.toFixed(0), 'P' + run.standing.pos, 'lap', c.lap, 'dist', c.dist.toFixed(0), (c.speed * 3.6).toFixed(0) + 'km/h', 'd', c.d.toFixed(1), c.offTrack ? 'off' : '', 'wing', c.wingDamage.toFixed(1), 'pen', run.standing.penalty, 'gap', run.standing.gapAhead.toFixed(1));
      }
      const r = run.result!; got += r.medal ? { gold: 'G', silver: 'S', bronze: 'B' }[r.medal] : '-'; figures.push(r.reason && !r.medal ? r.reason : showScore(m, scoreOf(m, r)));
    }
    line += `  ${p} ${got} ${arg('v', '0') === '1' ? '[' + figures.join(' ') + ']' : ''}`;
  }
  console.log(line);
}
