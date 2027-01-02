import { clamp01 } from '../core/math';
import { isRace, type CarState, type GameMode, type SessionLike } from '../core/types';
import { COMPOUNDS } from '../data/teams';
import type { Input } from '../input/input';
import { Tilt, requestTilt } from '../input/tilt';
import { pedalAt, ThumbWheel } from '../input/touch';
import { assistsFor } from '../game/assists';
import type { UIHost } from './contract';
import { RESET_TEXT } from './coach';
import { div, el, raw, span, type Kid } from './dom';
import type { Split } from './hud';
import { ICON, WHEEL } from './icons';
import { tyreDot } from './parts';
import { COMPOUND_LIST } from './text';

type Press = (e: PointerEvent, bounds: DOMRect) => void;
type Contact = { button: HTMLElement; move?: (e: PointerEvent) => void; release?: () => void };

/** Lives outside the HUD so the pause button and pedals survive H / HUD off. */
export class TouchDeck {
  private el = div('drive');
  private held = new Map<number, Contact>();
  private tilt?: Tilt;
  private keyboard = false;
  private pad = false;
  private racing = false;
  private refresh: (() => void)[] = [];

  constructor(private root: HTMLElement, private input: Input, private host: UIHost) {
    root.append(this.el);
    this.el.hidden = true;
    // Browsers only expose a physical keyboard through use. Ignore the software keyboard in forms.
    window.addEventListener('keydown', e => {
      if (e.repeat || this.keyboard || e.isComposing || e.target instanceof HTMLInputElement || e.code === 'Unidentified') return;
      this.keyboard = true;
      this.sync();
    }, true);
    window.addEventListener('pointerdown', e => {
      if (e.pointerType === 'touch' && this.keyboard) { this.keyboard = false; this.sync(); }
    }, true);
    input.onPads = connected => {
      if (this.pad !== connected) { this.pad = connected; this.sync(); }
    };
    window.addEventListener('gamepadconnected', e => {
      if (e.gamepad.buttons.length >= 10) input.onPads?.(true);
    });
    window.addEventListener('resize', () => this.clear());
    window.addEventListener('blur', () => this.clear());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.clear(); });
    for (const kind of ['gesturestart', 'gesturechange', 'contextmenu']) {
      document.addEventListener(kind, e => { if (!this.el.hidden) e.preventDefault(); }, { passive: false });
    }
    this.el.addEventListener('pointermove', e => this.held.get(e.pointerId)?.move?.(e));
    for (const kind of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
      this.el.addEventListener(kind, e => this.end(e.pointerId));
    this.sync();
  }

  private sync() {
    const touch = !this.pad && !this.keyboard;
    this.root.classList.toggle('touch', touch);
    this.input.useTouch(touch);
    const show = this.racing && touch;
    if (!show) { this.clear(); this.tilt?.stop(); }
    else if (this.el.hidden) this.tilt?.start();
    this.el.hidden = !show;
    document.documentElement.classList.toggle('touch-driving', show);
  }
  private end(id: number) {
    const contact = this.held.get(id);
    if (!contact) return;
    this.held.delete(id);
    contact.button.classList.remove('down');
    contact.release?.();
  }
  private clear() {
    for (const id of this.held.keys()) this.end(id);
    this.tilt?.reset();
    this.input.fingers.forEach(f => f.clear());
    for (const e of this.el.querySelectorAll<HTMLElement>('.drive__tyres')) e.hidden = true;
  }
  stop() {
    this.racing = false;
    this.sync();
    this.tilt = undefined;
    this.refresh = [];
    this.el.replaceChildren();
  }
  start(s: SessionLike, split: Split) {
    this.stop();
    this.racing = true;
    this.el.dataset.split = split ?? '';
    const method = this.host.settings.touchSteer;
    // Two drivers on one screen need independent controls.
    if (method === 'tilt' && !split) this.tilt = new Tilt();
    const { mode, circuitId, lesson } = s.config;
    const { autoGear } = assistsFor(mode, circuitId, this.host.settings.assists, lesson);
    for (const car of s.cars) if (car.player >= 0) this.el.append(this.controls(car, mode, autoGear));
    this.sync();
    this.update();
  }
  update() { if (!this.el.hidden) for (const f of this.refresh) f(); }

  /** A pointer owns one control until lifted, even if it strays across another button. */
  private button(name: string, label: string, content: Kid, press: Press, release?: () => void, drag = false) {
    const b = el('button', 'drive__key drive__' + name, content);
    b.type = 'button'; b.tabIndex = -1; b.setAttribute('aria-label', label);
    b.addEventListener('pointerdown', e => {
      if (this.el.hidden || e.pointerType !== 'touch' || b.classList.contains('down')) return;
      e.preventDefault();
      try { b.setPointerCapture(e.pointerId); } catch { return; }
      const bounds = b.getBoundingClientRect();
      b.classList.add('down');
      this.held.set(e.pointerId, { button: b, release, move: drag ? ev => press(ev, bounds) : undefined });
      press(e, bounds);
    });
    return b;
  }

  private controls(car: CarState, mode: GameMode, autoGear: boolean) {
    const slot = car.player, f = this.input.fingers[slot];
    const action = (a: 'pause' | 'camera' | 'reset' | 'pit' | 'hud', label: string, content: Kid = label) =>
      this.button(a, label, content, () => this.input.onAction({ slot, action: a }));
    const hold = (key: 'look' | 'boost' | 'drs', label: string, content: Kid = label) =>
      this.button(key, label, content, () => { f[key] = true; }, () => { f[key] = false; });
    const steering = div('drive__steering');
    const extra = div('drive__gears');
    if (!autoGear) extra.append(this.button('downshift', '기어 내림', '−', () => { f.shift = -1; }));
    if (this.host.settings.touchSteer === 'wheel') {
      const rim = raw(WHEEL), dial = new ThumbWheel();
      const wheel = this.button('dial', '조향 휠', rim, (e, r) => {
        const turn = dial.move(2 * (e.clientX - r.left) / r.width - 1, 2 * (e.clientY - r.top) / r.height - 1);
        f.wheel = .5 + turn / Math.PI;
        rim.style.transform = 'rotate(' + turn + 'rad)';
      }, () => { dial.reset(); f.wheel = .5; rim.style.transform = ''; }, true);
      steering.append(wheel);
    } else {
      const bar = el('i');
      const steer = (x: number) => {
        f.wheel = x;
        bar.style.left = (x * 100) + '%';
      };
      const wheel = this.button('wheel', '조향', span('drive__track', bar), (e, r) => {
        steer(clamp01((e.clientX - r.left) / r.width));
      }, () => steer(.5), true);
      steering.append(wheel);
      const tilt = this.tilt;
      if (tilt) {
        const centre = el('button', 'drive__key drive__centre', '기울기 켜기');
        centre.type = 'button';
        centre.onclick = async () => {
          if (tilt.read(performance.now()) !== undefined) tilt.reset();
          else if (await requestTilt() && tilt === this.tilt && !this.el.hidden) tilt.start();
          else centre.textContent = '센서 사용 불가';
        };
        extra.append(centre);
        let active = false;
        this.refresh.push(() => {
          const x = tilt.read(performance.now());
          if (active !== (x !== undefined)) {
            active = !active;
            centre.textContent = active ? '중앙 맞춤' : '기울기 켜기';
          }
          if (!wheel.classList.contains('down') && f.wheel !== (x ?? .5)) steer(x ?? .5);
        });
      }
    }
    if (!autoGear) extra.append(this.button('upshift', '기어 올림', '+', () => { f.shift = 1; }));
    if (extra.childElementCount) steering.prepend(extra);
    const boost = hold('boost', '배터리 부스터', span('', raw(ICON.bolt), 'BOOST'));
    const pedal = (key: 'throttle' | 'brake', label: string) => {
      const fill = el('i');
      const set = (y: number) => {
        f[key] = pedalAt(y);
        fill.style.transform = 'scaleY(' + f[key] + ')';
        // Sliding beyond full gas into BOOST frees the other thumb to keep steering.
        if (key === 'throttle') {
          f.overtake = y > 1.1;
          boost.classList.toggle('linked', f.overtake);
        }
      };
      return this.button(key, label, span('', fill, el('b', '', label)), (e, r) => set((r.bottom - e.clientY) / r.height), () => set(0), true);
    };
    const tools = div('drive__tools', action('camera', '시점'), action('hud', 'HUD'), action('pause', '일시정지', el('i')));
    const left = div('drive__left'), row = div('drive__row', hold('look', '뒤 보기'), action('reset', RESET_TEXT[mode] ?? '복귀'));
    if (isRace(mode)) {
      const pit = action('pit', '피트', 'PIT');
      const choices = div('drive__tyres', ...COMPOUND_LIST.map(compound =>
        this.button('compound', COMPOUNDS[compound].nameKo, tyreDot(compound), () => {
          this.input.onAction({ slot, action: 'pit', compound });
          choices.hidden = true;
        })));
      choices.hidden = true;
      const tyre = this.button('tyre', '다음 타이어', null, () => { choices.hidden = !choices.hidden; });
      this.refresh.push(() => {
        const p = car.pit;
        if (tyre.textContent !== p.next) tyre.replaceChildren(tyreDot(p.next));
        pit.classList.toggle('requested', p.phase === 'requested');
      });
      row.append(pit, tyre);
      left.append(choices);
    }
    left.append(steering, row);
    const right = div('drive__right', hold('drs', 'DRS'), boost, pedal('brake', '브레이크'), pedal('throttle', '가속'));
    const area = div('drive__area', tools, left, right);
    area.dataset.slot = String(slot);
    return area;
  }
}
