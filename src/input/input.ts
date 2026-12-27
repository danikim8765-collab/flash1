import { approach, clamp, clamp01, lerp, smoothstep } from '../core/math';
import { emptyControls, type Compound, type Controls } from '../core/types';
import { KeySteer } from '../sim/vehicle';
import { MouseWheel } from './mouse';

export type Action = 'pit' | 'camera' | 'reset' | 'pause' | 'hud' | 'nextTyre' | 'prevTyre' | 'drs' | 'skip';
export interface ActionEvent { slot: number; action: Action; compound?: Compound }

interface Bind { up: string[]; down: string[]; left: string[]; right: string[]; boost: string[]; drs: string[]; look: string[]; gearUp: string[]; gearDown: string[] }
const SOLO: Bind = { up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], boost: ['ShiftLeft', 'ShiftRight', 'KeyF'], drs: ['Space'], look: ['KeyV'], gearUp: ['KeyE', 'Period'], gearDown: ['KeyQ', 'Comma'] };
const P1: Bind = { up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'], boost: ['ShiftLeft', 'KeyF'], drs: ['Space'], look: ['KeyV'], gearUp: [], gearDown: [] };
/**
 * No Shift for player two. Both Shifts are one modifier to the system: letting go of one can drop the other, holding the right one for eight seconds
 * opens Windows' filter-keys question, and small keyboards do not pass it on together with two arrows. Three plain keys on two rows do the same job,
 * so a keyboard that swallows one of them next to the arrows still has another.
 */
const P2: Bind = { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'], boost: ['Slash', 'Semicolon', 'KeyL'], drs: ['Quote'], look: ['Comma'], gearUp: [], gearDown: [] };

const SOLO_ACT: Record<string, Partial<ActionEvent>> = {
  KeyP: { action: 'pit' }, KeyC: { action: 'camera' }, KeyR: { action: 'reset' }, KeyH: { action: 'hud' },
  Digit1: { action: 'pit', compound: 'S' }, Digit2: { action: 'pit', compound: 'M' }, Digit3: { action: 'pit', compound: 'H' }, Digit4: { action: 'pit', compound: 'I' }, Digit5: { action: 'pit', compound: 'W' },
};
const DUEL_ACT: Record<string, ActionEvent> = {
  KeyQ: { slot: 0, action: 'pit' }, KeyZ: { slot: 0, action: 'nextTyre' }, KeyC: { slot: 0, action: 'camera' }, KeyR: { slot: 0, action: 'reset' },
  Enter: { slot: 1, action: 'pit' }, Period: { slot: 1, action: 'nextTyre' }, KeyM: { slot: 1, action: 'camera' }, Backspace: { slot: 1, action: 'reset' }, KeyH: { slot: 0, action: 'hud' },
};
const GAME_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab', 'Slash', 'Semicolon', 'Quote', 'Backspace']);

/** where the key sits. Some input methods and remote desktops send no code: then the character has to do */
const NAMED: Record<string, string> = { ' ': 'Space', '/': 'Slash', '?': 'Slash', ';': 'Semicolon', ':': 'Semicolon', "'": 'Quote', '"': 'Quote', ',': 'Comma', '.': 'Period' };
export function codeOf(e: { code: string; key: string; location?: number }): string {
  if (e.code && e.code !== 'Unidentified') return e.code;
  const k = e.key ?? ''; if (/^[a-z]$/i.test(k)) return 'Key' + k.toUpperCase(); if (/^\d$/.test(k)) return 'Digit' + k;
  return k === 'Shift' ? (e.location === 2 ? 'ShiftRight' : 'ShiftLeft') : NAMED[k] ?? k;
}

class PadState { prev: boolean[] = []; steer = 0; }

export class Input {
  /** set by the game: true only while cars are being driven */
  get driving() { return this.on; } set driving(v: boolean) { if (v && !this.on) this.wheel.center(); this.on = v; if (v) this.soon = false; this.grab(); }
  private on = false;
  get duel() { return this.two; } set duel(v: boolean) { this.two = v; this.grab(); }
  private two = false;
  /** steering with the mouse (Settings.steerBy, mouseSteer); one mouse cannot serve two, so a duel stays on the keys */
  get mouse() { return this.byMouse; } set mouse(v: boolean) { this.byMouse = v; this.grab(); }
  private byMouse = false; mouseQuick = 1;
  private wheel = new MouseWheel(); private buttons = 0; private scrollT = 0; private scrolled = 0; private holding = false;
  /** the mouse is a steering wheel right now: no cursor, no clicks */
  private grab() {
    const h = this.on && this.byMouse && !this.two;
    if (h !== this.holding) { this.holding = h; this.buttons = 0; if (h) this.wheel.center(); document.documentElement.classList.toggle('wheeling', h); }
    if (this.wanted) { this.tries = 8; this.seize(); } else if (document.pointerLockElement) document.exitPointerLock();
  }
  /** a race is being built. Browsers hand over the mouse only right after a key or a click, and that was the start button */
  expect(v: boolean) { this.soon = v; this.grab(); }
  private soon = false;
  /**
   * The browser holds the cursor (pointer lock) while the mouse is the wheel, so it can never run into the edge of the screen.
   * Escape makes the browser let go and keeps the key to itself: losing the mouse means pause. Without the lock, moves are read off the cursor.
   */
  private get wanted() { return this.byMouse && !this.two && (this.on || this.soon); }
  private locked = false; private tries = 0; private triedT = -1e4; private lostT = -1e4;
  private seize() {
    const now = performance.now(); if (this.locked || !this.wanted || now - this.triedT < 350) return;
    this.triedT = now; this.tries--;
    // refused without a fresh key press, and for a second after Escape: asked again a few times, then with the next key or click
    try { (document.body.requestPointerLock?.() as unknown as Promise<void> | undefined)?.catch?.(() => {}); } catch { /* not in this browser */ }
  }
  /** cursor px per unit of movementX: some browsers count screen pixels there, others CSS pixels. Measured while the cursor is free */
  private get unit() { return this.mm > 200 ? clamp(this.mc / this.mm, 0.3, 3) : 1; }
  private lastX = NaN; private mc = 0; private mm = 0;
  private hand(e: MouseEvent): number {
    if (this.locked) return Math.abs(e.movementX) > window.innerWidth / 2 ? 0 : e.movementX * this.unit;
    const d = e.clientX - this.lastX; this.lastX = e.clientX; if (!(Math.abs(d) < 200)) return Number.isNaN(d) ? 0 : d;
    if (e.movementX * d > 0) { this.mc += Math.abs(d); this.mm += Math.abs(e.movementX); }
    return d;
  }
  /** wheel position -1..1 for the picture of it, or null while something else steers */
  get hands(): number | null { return this.holding && !this.usingPad[0] ? this.shown : null; }
  private shown = 0;
  /** how eagerly the wheel follows the keys (Settings.keySteer) */
  quick = 1;
  onAction: (e: ActionEvent) => void = () => {};
  /** gamepad menu navigation */
  onNav: (dir: 'up' | 'down' | 'left' | 'right' | 'ok' | 'back' | 'start') => void = () => {};
  readonly look = [false, false];
  /** battery key or button down, whether or not the car can use it right now */
  readonly boost = [false, false];
  readonly usingPad = [false, false];
  private down = new Set<string>();
  private keySteer = [new KeySteer(), new KeySteer()];
  private pads = [new PadState(), new PadState(), new PadState(), new PadState()];
  private out = [emptyControls(), emptyControls()];
  private shiftQ = [0, 0];
  private navT = 0;

  constructor() {
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked; this.locked = !!document.pointerLockElement; this.lastX = NaN;
      if (this.locked && !this.wanted) document.exitPointerLock();
      if (was && !this.locked && this.holding) { this.lostT = performance.now(); this.onAction({ slot: 0, action: 'pause' }); }
    });
    // should a browser pass that Escape on after all, it must not close the pause menu it has just opened
    window.addEventListener('keydown', (e) => { if (e.code === 'Escape' && performance.now() - this.lostT < 300) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
    window.addEventListener('keydown', (e) => {
      const code = codeOf(e);
      if (code !== 'Escape') this.seize();
      if (this.driving && GAME_KEYS.has(code)) e.preventDefault();
      // held keys are always known, so a throttle held through the fly-by or a menu still counts afterwards
      if (!e.metaKey) this.down.add(code);
      if (!this.driving || e.repeat) return;
      if (code === 'Escape') { this.onAction({ slot: 0, action: 'pause' }); return; }
      if (this.duel) { const a = DUEL_ACT[code]; if (a) this.onAction(a); return; }
      const a = SOLO_ACT[code]; if (a) this.onAction({ slot: 0, action: a.action!, compound: a.compound });
      if (SOLO.gearUp.includes(code)) this.shiftQ[0] = 1;
      if (SOLO.gearDown.includes(code)) this.shiftQ[0] = -1;
    });
    window.addEventListener('keyup', (e) => {
      const code = codeOf(e); this.down.delete(code);
      // browsers drop the second Shift keyup when both are held
      if (code.startsWith('Shift') && !e.shiftKey) { this.down.delete('ShiftLeft'); this.down.delete('ShiftRight'); }
    });
    window.addEventListener('blur', () => { this.down.clear(); this.buttons = 0; });
    const mouse = (e: MouseEvent) => {
      const d = this.hand(e); if (!this.holding) return;
      this.wheel.move(d, window.innerWidth);
      this.buttons = e.buttons; if (e.movementX || e.buttons) this.usingPad[0] = false;
    };
    window.addEventListener('mousemove', mouse); window.addEventListener('mouseup', mouse);
    window.addEventListener('mousedown', (e) => { mouse(e); this.seize(); if (this.holding) e.preventDefault(); });
    window.addEventListener('contextmenu', (e) => { if (this.holding) e.preventDefault(); });
    // one notch, one gear: a touchpad sends dozens of small ones for a single stroke
    window.addEventListener('wheel', (e) => {
      if (!this.holding) return;
      if (e.timeStamp - this.scrollT > 60) this.scrolled = 0; this.scrollT = e.timeStamp;
      if (this.scrolled === Infinity) return;
      this.scrolled += e.deltaMode === 0 ? e.deltaY : e.deltaY * 40;
      if (Math.abs(this.scrolled) >= 30) { this.shiftQ[0] = this.scrolled < 0 ? 1 : -1; this.scrolled = Infinity; }
    }, { passive: true });
  }
  clear() { this.wheel.center(); this.keySteer[0].reset(); this.keySteer[1].reset(); }

  private any(codes: string[]) { for (const c of codes) if (this.down.has(c)) return true; return false; }

  /** poll once per frame, before the simulation */
  poll(dt: number, speeds: [number, number]): [Controls, Controls] {
    for (let s = 0; s < 2; s++) {
      const o = this.out[s]; o.shift = 0; o.drs = false; o.boost = false; o.steer = 0; o.throttle = 0; o.brake = 0;
      this.look[s] = false;
      if (s === 1 && !this.duel) continue;
      const b = this.duel ? (s ? P2 : P1) : SOLO;
      const L = this.any(b.left), R = this.any(b.right);
      o.steer = this.keySteer[s].update(L, R, speeds[s], dt, this.quick);
      o.throttle = this.any(b.up) ? 1 : 0; o.brake = this.any(b.down) ? 1 : 0;
      if (s === 0 && this.holding) {
        if (!this.locked && this.tries > 0) this.seize();
        const w = this.wheel.update(dt, speeds[0], this.mouseQuick);
        // a steering key wins for as long as it is held; a pad in use leaves the mouse out of it
        if (this.usingPad[0]) o.steer = L || R ? o.steer : 0; else { if (!L && !R) o.steer = w; if (this.buttons & 1) o.brake = 1; if (this.buttons & 2) o.throttle = 1; }
        this.shown = o.steer;
      }
      o.boost = this.any(b.boost); o.drs = this.any(b.drs); this.look[s] = this.any(b.look);
      o.shift = this.shiftQ[s]; this.shiftQ[s] = 0;
      if (L || R || o.throttle || o.brake) this.usingPad[s] = false;
    }
    this.pollPads(dt, speeds); this.boost[0] = this.out[0].boost; this.boost[1] = this.duel && this.out[1].boost;
    return this.out as [Controls, Controls];
  }

  private pollPads(dt: number, speeds: [number, number]) {
    const list = navigator.getGamepads ? navigator.getGamepads() : [];
    const live: Gamepad[] = [];
    for (const g of list) if (g && g.connected && g.buttons.length >= 10) live.push(g);
    this.navT -= dt;
    live.slice(0, 2).forEach((g, k) => {
      // one pad in a duel belongs to player 2, so the keyboard owner keeps the keys
      const slot = this.duel ? (live.length === 1 ? 1 : k) : 0;
      const ps = this.pads[g.index % 4], btn = (i: number) => !!g.buttons[i]?.pressed, hit = (i: number) => btn(i) && !ps.prev[i];
      const ax = g.axes[0] ?? 0, ay = g.axes[1] ?? 0;
      if (!this.driving) {
        if (hit(12)) this.onNav('up'); if (hit(13)) this.onNav('down'); if (hit(14)) this.onNav('left'); if (hit(15)) this.onNav('right');
        if (hit(0)) this.onNav('ok'); if (hit(1)) this.onNav('back'); if (hit(9)) this.onNav('start');
        if (this.navT <= 0 && Math.max(Math.abs(ax), Math.abs(ay)) > 0.6) {
          this.onNav(Math.abs(ax) > Math.abs(ay) ? (ax > 0 ? 'right' : 'left') : ay > 0 ? 'down' : 'up'); this.navT = 0.22;
        }
      } else {
        const o = this.out[slot], dz = 0.09;
        const mag = clamp01((Math.abs(ax) - dz) / (1 - dz)), want = -Math.sign(ax) * Math.pow(mag, 1.45);
        ps.steer = approach(ps.steer, want, dt * lerp(9, 5, smoothstep(15, 85, speeds[slot])));
        const thr = g.buttons[7]?.value ?? 0, brk = g.buttons[6]?.value ?? 0;
        if (mag > 0 || thr > 0.05 || brk > 0.05) this.usingPad[slot] = true;
        if (this.usingPad[slot]) { o.steer = clamp(Math.abs(o.steer) > Math.abs(ps.steer) ? o.steer : ps.steer, -1, 1); o.throttle = Math.max(o.throttle, thr); o.brake = Math.max(o.brake, brk); }
        o.boost ||= btn(0); o.drs ||= btn(5); this.look[slot] ||= btn(1);
        if (hit(0)) this.onAction({ slot, action: 'skip' });
        if (hit(5)) o.shift = 1; if (hit(4)) o.shift = -1;
        if (hit(2)) this.onAction({ slot, action: 'pit' });
        if (hit(3)) this.onAction({ slot, action: 'camera' });
        if (hit(8)) this.onAction({ slot, action: 'reset' });
        if (hit(9)) this.onAction({ slot, action: 'pause' });
        if (hit(15)) this.onAction({ slot, action: 'nextTyre' }); if (hit(14)) this.onAction({ slot, action: 'prevTyre' });
      }
      ps.prev = g.buttons.map((b) => b.pressed);
    });
  }

  /** short controller buzz */
  rumble(slot: number, strong: number, weak: number, ms: number) {
    if (!this.usingPad[slot]) return;
    const live = (navigator.getGamepads?.() ?? []).filter((g): g is Gamepad => !!g && g.connected);
    const g = this.duel && live.length > 1 ? live[slot] : live[0];
    const act = (g as any)?.vibrationActuator;
    act?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: clamp01(strong), weakMagnitude: clamp01(weak) }).catch(() => {});
  }
}
