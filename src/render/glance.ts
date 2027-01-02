/**
 * Would a new picture look any different from the last one? A picture is described by a few numbers, each in steps that one can just
 * about see: half a pixel for places, a shade for lights. They are compared with those of the last picture that was really taken, not
 * with the last frame, so that slow movements add up and nothing ever lags behind by more than a step.
 */
export class Glance {
  private last: number[] = [];
  /** the largest change since the last picture, in steps. Without one there is everything to see */
  since(now: readonly number[]): number {
    if (now.length !== this.last.length) return Infinity;
    let m = 0; for (let i = 0; i < now.length; i++) m = Math.max(m, Math.abs(now[i] - this.last[i])); return m;
  }
  take(now: readonly number[]): void { this.last.length = now.length; for (let i = 0; i < now.length; i++) this.last[i] = now[i]; }
}

/** what the picture is doing: hardly anything, something in it moves, or the camera itself does */
export type Pace = 'rest' | 'busy' | 'turn';
/** one moment of the garage */
export interface Moment {
  /** CSS pixels: where a few marks on the car and the wall are in the picture, and how high it is */
  places: readonly number[]; h: number;
  /** brightness of everything that shines, 0 to about 2 */
  lights: readonly number[];
  /** goes up when the car itself looks different */
  rev: number;
  /** how far the sun has gone round the car, in squares of its shadow */
  sun: number;
  /** something moves that none of these numbers tell */
  stir: boolean;
  /** only the light that runs round the circuit on the wall does */
  ribbon: boolean;
}
/** seconds: a garage in which nothing changes is drawn once in this time all the same, in case something did; a slow movement is drawn no more often than this. (A frame may be a little early) */
const REST = 1, SLOW = 1 / 30 - .004;
/** a light that is this much brighter counts as one pixel */
const SHADE = 1 / 125;
/** screen heights per second: from here on the camera moves, and from here on it stands again. Its own slow walk stays below */
const QUICK = .05, STILL = .035;
/**
 * Decides when the garage is drawn again, and how much of it. The slow walk of the camera moves the car by a sixth of a pixel per frame:
 * nobody sees more than every third of these pictures, and the soft reflection in the floor and the shadow can stay longer still.
 */
export class Watch {
  pace: Pace = 'busy';
  /** after `look` has said yes: are the reflection and the shadow to be drawn again too? */
  floor = true; shadow = true;
  private readonly placesSeen = new Glance(); private readonly lightsSeen = new Glance(); private readonly floorSeen = new Glance(); private readonly shadowSeen = new Glance();
  private rest = 0; private floorT = 0; private shadowT = 0;
  /** is there anything new to see since the last picture? Whoever gets a yes draws one */
  look(m: Moment, dt: number): boolean {
    this.rest += dt; this.floorT += dt; this.shadowT += dt;
    const lights = m.lights.map((v) => v / SHADE), moved = this.placesSeen.since(m.places), step = Math.max(moved, this.lightsSeen.since(lights)), speed = moved / Math.max(this.rest, 1e-3) / m.h, was = this.pace, alive = m.stir || m.ribbon;
    this.pace = speed > (was === 'turn' ? STILL : QUICK) ? 'turn' : alive ? 'busy' : 'rest';
    // the moment the camera stands again the sharp picture is due
    if (!(alive || step >= 1 || (step >= .5 && this.rest >= SLOW) || this.rest >= REST || (was === 'turn' && this.pace !== 'turn'))) return false;
    const floor = [...m.places, ...lights, m.rev], shadow = [m.sun, m.rev];
    this.floor = m.stir || this.floorT >= REST || (m.ribbon && this.floorT >= SLOW) || this.floorSeen.since(floor) >= 1; this.shadow = m.stir || this.shadowT >= REST || this.shadowSeen.since(shadow) >= 1;
    this.placesSeen.take(m.places); this.lightsSeen.take(lights); this.rest = 0;
    if (this.floor) { this.floorSeen.take(floor); this.floorT = 0; } if (this.shadow) { this.shadowSeen.take(shadow); this.shadowT = 0; } return true;
  }
}
