import type { RaceConfig } from '../core/types';
import type { RaceEngineer } from '../sim/engineer';
import type { RaceSession } from '../sim/session';
import { SNAP, capture, packGround, restore, unpackGround, type Snapshot } from '../sim/snapshot';
import type { Track } from '../track/track';
import type { StartRequest } from '../ui/contract';
import { forget, load, save, saveOften } from './docs';

/** a Grand Prix and a season race can both be waiting, neither writes over the other */
export type Slot = 'gp' | 'season';
export const slotOf = (mode: string, players: number): Slot | null => (players === 1 && (mode === 'gp' || mode === 'season') ? mode : null);
/** what a menu says about a race that is waiting */
export interface Waiting { resultId?: string; circuitId: string; lap: number; laps: number; pos: number; cars: number; /** seconds driven so far */ time: number; /** ms since 1970 */ at: number; /** the round of the story it belongs to */ tag?: string }
export interface KeptRace { v: number; info: Waiting; req: StartRequest; cfg: RaceConfig; track: [n: number, length: number]; state: Snapshot; ground: string | null }

// Guest races can run over local HTTP where randomUUID is unavailable.
export const newResultId = () => crypto.getRandomValues(new Uint32Array(4)).join('-');
const key = (s: Slot) => 'race/' + s;
/** the menus ask often, and the document is long */
const seen = new Map<Slot, Waiting | null>();
export function kept(slot: Slot): KeptRace | null { const k = load<KeptRace>(key(slot)); return k && k.v === SNAP && k.cfg && k.state ? k : null; }
export function waiting(slot: Slot): Waiting | null { if (!seen.has(slot)) seen.set(slot, kept(slot)?.info ?? null); return seen.get(slot)!; }
export function drop(slot: Slot) { seen.set(slot, null); forget(key(slot)); }
/** the documents have been exchanged behind our back */
export function lookAgain() { seen.clear(); }
export const fits = (k: KeptRace, t: Track) => k.track[0] === t.n && Math.abs(k.track[1] - t.length) < 0.01;

/** seconds between two saves on the road, and between two pictures of the ground */
const EVERY = 20, GROUND = 45;

/** Writes the running race down again and again, so that switching off costs nothing but the seconds since the last time. */
export class Keeper {
  private t = 0; private groundT = 8; private ground: string | null; private busy = false; private over = false;
  /** false once a save has failed: there is no room, and the player ought to know */
  ok = true;
  constructor(readonly slot: Slot, private readonly s: RaceSession, private readonly eng: RaceEngineer[], private readonly req: StartRequest, ground: string | null = null, readonly resultId = newResultId()) { this.ground = ground; }

  tick(dt: number) {
    if (this.over || this.s.phase !== 'race') return;
    const c = this.s.playerCar(0)!.st; this.t += dt; this.groundT -= dt;
    if (this.groundT <= 0 && !this.busy) { this.groundT = GROUND; void this.picture(); }
    // a save takes a few milliseconds: on a straight nobody notices
    if (this.t > EVERY && ((c.brake < 0.05 && Math.abs(c.ay) < 6) || this.t > EVERY + 12)) this.now(true);
  }
  private async picture() { this.busy = true; try { this.ground = await packGround(this.s.ground); } catch { /* an old browser: the road will look fresh */ } this.busy = false; }

  /** the race stands still: time to photograph the road as well */
  rest() { if (this.now() && !this.busy) void this.picture().then(() => { this.groundT = GROUND; this.now(); }); }
  /** false: there is nothing to go back to (not started, or already decided) */
  now(often = false): boolean {
    const s = this.s, c = s.playerCar(0)?.st; if (this.over || !c || s.phase !== 'race' || c.finished || c.retired) return false;
    this.t = 0;
    const info: Waiting = { resultId: this.resultId, circuitId: s.config.circuitId, lap: Math.max(1, Math.min(s.config.laps, c.lap + 1)), laps: s.config.laps, pos: s.posOf(c.id), cars: s.cars.length, time: s.time, at: Date.now(), ...(this.req.tag ? { tag: this.req.tag } : {}) };
    const doc: KeptRace = { v: SNAP, info, req: this.req, cfg: s.config, track: [s.track.n, s.track.length], state: capture(s, this.eng), ground: this.ground };
    this.ok = (often && saveOften(key(this.slot), doc)) || save(key(this.slot), doc) || save(key(this.slot), { ...doc, ground: null }); if (this.ok) seen.set(this.slot, info);
    return this.ok;
  }
  /** A pending ground compression must not write this race back after leaving. */
  detach() { this.over = true; }
  /** the race has its result: nothing to go back to any more */
  done() { this.detach(); drop(this.slot); }
}

/** the race goes on where it was left; `s` and its engineers are fresh from the same configuration */
export async function revive(k: KeptRace, s: RaceSession, eng: RaceEngineer[]) {
  restore(s, k.state, eng);
  if (k.ground) await unpackGround(s.ground, k.ground).catch(() => false);
}
