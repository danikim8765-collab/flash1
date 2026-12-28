/** Simulated humans for AI tests: on/off keys through KeySteer, decisions 15× a second. */
import { KeySteer, PLAYER_ASSISTS } from '../src/sim/vehicle';
import { pedalToward, steerToward } from '../src/sim/follow';
import { raceLines } from '../src/sim/ai/lines';
import { loopDelta } from '../src/core/math';
import { emptyControls, type PlayerConfig } from '../src/core/types';
import type { Hooks } from './ai-recorder';
import type { RaceSession } from '../src/sim/session';

export function humanPlayers(kinds: string): PlayerConfig[] {
  return [...kinds].map((k, i) => ({ name: `Human${i + 1}`, code: `HU${i + 1}`, teamId: i ? 'valdren' : 'mirae', seat: 0 as const, assists: { ...PLAYER_ASSISTS }, compound: 'M' as const }));
}
export function humanHooks(kinds: string): Hooks {
  if (!kinds) return {};
  const bots = [...kinds].map((k, i) => new KeyBot(i, k));
  return { before: (s, dt) => bots.forEach((b) => b.step(s, dt)) };
}

export class KeyBot {
  private ks = new KeySteer(); private ctl = emptyControls();
  private l = false; private r = false; private t = false; private b = false; private acc = 0; private lost = 0; private asked = -1;
  constructor(private slot: number, private kind: string) {}
  step(s: RaceSession, dt: number) {
    const v = s.playerCar(this.slot);
    if (!v) return;
    const c = v.st, track = s.track, ctl = this.ctl;
    // the leader's flag is not theirs: they drive on to their own
    if (s.phase !== 'race' && !(s.phase === 'finished' && !c.finished)) { ctl.throttle = s.phase === 'lights' ? 0 : 1; ctl.brake = 0; ctl.steer = 0; s.setControls(this.slot, ctl); return; }
    // a human who is stuck presses R
    // does what the crew says
    if (s.long && c.lap !== this.asked && c.pit.phase === 'none' && loopDelta(track.pit.s0, c.s, track.length) > 0 && loopDelta(track.pit.s0, c.s, track.length) < 500) { this.asked = c.lap; const o = s.pitPlan(c.id); if (o.plan === 0) s.requestPit(c.id, true); }
    this.lost = c.speed < 4 && s.time > 8 && !(this.kind === 'p' && s.time < 165) ? this.lost + dt : 0;
    if (this.lost > 2.5) { this.lost = 0; s.resetCar(c.id); }
    const L = raceLines(track), pace = this.kind === 'f' ? 0.96 : this.kind === 's' ? 0.8 : 0.88;
    const g = (v.maxLat(50, s.weather.wetLine) / (1.78 * (9.81 + (2.4 * 2500) / 790))) * pace;
    let want = L.speed(track.idx(c.s + c.u * 0.06), 0, g);
    // p: stops on the racing line a third of the way round lap 2 for 25 s
    if (this.kind === 'p' && c.lap >= 1 && s.time > 100 && s.time < 160 && c.s > track.length * 0.33) want = 0;
    // a human sees the car ahead and does not drive through it
    for (const o of s.cars) if (o !== c && !o.retired) { const ds = loopDelta(o.s, c.s, track.length); if (ds > 3 && ds < 45 && Math.abs(o.d - c.d) < 2) want = Math.min(want, Math.sqrt(Math.max(0, o.u * o.u + 24 * (ds - 6.8)))); }
    const st = steerToward(v, track, (k) => track.line[k], s.weather.wetLine), ped = pedalToward(v, want);
    this.acc += dt;
    if (this.acc > 1 / 15) {
      this.acc = 0;
      const e = st - this.ks.value;
      this.l = st > 0.12 && e > -0.06; this.r = st < -0.12 && e < 0.06; this.t = ped > 0.05; this.b = ped < -0.12;
    }
    ctl.steer = this.ks.update(this.l, this.r, c.u, dt); ctl.throttle = this.t ? 1 : 0; ctl.brake = this.b ? 1 : 0; ctl.boost = c.battery > 0.5 && c.u < 70 && this.t && Math.abs(st) < 0.2; ctl.drs = true;
    s.setControls(this.slot, ctl);
  }
}
