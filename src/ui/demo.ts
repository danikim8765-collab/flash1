/** While the instructor shows a lesson: what it is, what it takes, and the keys he is pressing. One press and the wheel is ours. */
import { keyName } from '../input/bindings';
import type { LessonRun } from '../sim/school';
import type { Ctx } from './ctx';
import { keyOr, keysOf } from './coach';
import { Flag, div, raw } from './dom';
import { Cluster } from './hud';
import { ICON } from './icons';
import { lessonFacts, lessonPrize, schoolPage } from './lessons';
import type { Page } from './nav';
import { H_BACK, goButton, page, type Hint } from './parts';
import { brief } from './scenes';

export interface DemoPage { page: Page; update(dt: number): void }
export function demoPage(c: Ctx, run: LessonRun): DemoPage {
  const { host } = c, l = run.lesson, car = run.v.st, k = keysOf(false, 0), auto = l.assists.autoGear ?? host.settings.assists.autoGear;
  const start = goButton('시험 시작', () => { host.uiSound('start'); host.takeWheel(); }), b = brief(lessonFacts(l), l.name, l.goal, lessonPrize(l, host.lessons()[l.id] ?? null));
  // the keys as they lie under the hand, lit while he holds them
  const key = (keys: string[], pad: string, cls = '') => new Flag(div('dk ' + cls, keyOr(keys, pad)), 'on'), gas = key(k.thr, 'RT', 'dk--gas'), brake = key(k.brk, 'LT', 'dk--brake'), left = key(k.steer.slice(0, 1), '←', 'dk--l'), right = key(k.steer.slice(1), '→', 'dk--r');
  const shift = auto ? null : key([keyName(l.id === 'up' ? 'gearUp' : 'gearDown')], l.id === 'up' ? 'RB' : 'LB', 'dk--x'), boost = l.id === 'pass' ? key(k.boost, 'A', 'dk--x') : null;
  const clu = new Cluster(car, host, true, null, () => auto, () => false), pads = div('dks', (shift ?? boost)?.el as HTMLElement ?? null, gas.el as HTMLElement, left.el as HTMLElement, brake.el as HTMLElement, right.el as HTMLElement);
  // what matters this very moment, big, where the eyes are
  const says: Record<string, HTMLElement> = { brake: div('call call--brake', keyOr(k.brk, 'LT'), '브레이크'), gas: div('call call--gas', keyOr(k.thr, 'RT'), '풀 가속'), up: div('call', keyOr([keyName('gearUp')], 'RB'), '기어 업'), down: div('call', keyOr([keyName('gearDown')], 'LB'), '기어 다운'), boost: div('call call--boost', keyOr(k.boost, 'A'), raw(ICON.bolt), '배터리') };
  const calls = Object.entries(says).map(([id, e]) => [id, new Flag(e, 'on')] as const); let held = '', till = 0, now = 0, n = 0;
  const e = page('dem', '라이센스', [[['Enter'], 'A', '시작'] as Hint, H_BACK], div('dem__s'), div('brf', b.facts, b.name, b.goal, b.prize, start), div('dem__call', ...Object.values(says)), div('dem__r', pads, div('dem__clu', clu.el)));
  return {
    page: { id: 'demo', el: e, depth: 3, first: () => start, start: () => start.click(), back: () => { host.uiSound('back'); host.quitToMenu(); c.open(schoolPage(c, l.id)); } },
    update(dt) {
      now += dt; const act = run.act.kind; if (act && act !== 'turn') { if (act !== held || now > till) held = act; till = now + 0.34; } else if (now > till) held = '';
      for (const [id, f] of calls) f.set(id === held);
      gas.set(car.throttle > 0.3); brake.set(car.brake > 0.12); left.set(car.steerAngle > 0.012); right.set(car.steerAngle < -0.012); shift?.set(act === 'up' || act === 'down'); boost?.set(car.boosting);
      clu.update(dt); if (n++ % 3 === 0) clu.drawTrace();
    },
  };
}
