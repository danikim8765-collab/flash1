/** The season's pit crew: how many tools it has, what level that makes, and how long a stop takes now. */
import { CREW, crewLevel, meanStop, toolsFor, toolsOf } from '../data/crew';
import type { SeasonState, UIHost } from './contract';
import { div, raw, reducedMotion, span } from './dom';
import { PIC } from './icons';
import { pop, roll } from './motion';

const sec = (v: number) => `${v.toFixed(2)}초`;
/** `fresh`: the last race has just been added; its tools drop in one by one */
export function crewRow(host: UIHost, s: SeasonState, fresh = false): HTMLElement {
  const all = toolsOf(s.results), old = fresh ? toolsOf(s.results.slice(0, -1)) : all, was = crewLevel(old), now = crewLevel(all);
  const pips: HTMLElement[] = [], sets = CREW.steps.map((n, k) => { const g = span('crw__set' + (k < was ? ' full' : '')); for (let i = k ? CREW.steps[k - 1] : 0; i < n; i++) { const p = span('crw__pip' + (i < old ? ' on' : '')); pips.push(p); g.append(p); } return g; });
  const time = span('crw__t', sec(meanStop(was))), gain = all - old;
  const e = div('crw', raw(PIC.gun, 'crw__i'), span('crw__n', '피트 정차'), time, div('crw__sets', ...sets),
    fresh ? span('crw__g', `+${gain}`) : div('crw__how', ...([[1, '우승'], [3, '3위'], [10, '10위']] as const).map(([p, t]) => span('crw__w', t, span('', `+${toolsFor(p)}`)))));
  e.setAttribute('aria-label', `피트 정차 ${sec(meanStop(now))}`);
  if (!fresh) return e;
  const fill = (i: number) => { pips[i].classList.add('on'); pop(pips[i], 2.2); host.uiSound('count'); };
  const level = (k: number) => { sets[k].classList.add('full'); pop(sets[k], 1.18, 420); e.classList.add('up'); roll(time, meanStop(k + 1), sec, { from: meanStop(k), ms: 420 }); host.uiSound('gain'); };
  const top = Math.min(all, pips.length);
  if (reducedMotion()) { for (let i = old; i < top; i++) pips[i].classList.add('on'); for (let k = was; k < now; k++) sets[k].classList.add('full'); time.textContent = sec(meanStop(now)); return e; }
  // after the points have rolled: tool by tool, and whenever a set is full the clock drops
  let at = 1500;
  for (let i = old; i < top; i++) { const n = i, k = (CREW.steps as readonly number[]).indexOf(i + 1); window.setTimeout(() => { if (!e.isConnected) return; fill(n); if (k >= 0) level(k); }, at); at += k >= 0 ? 560 : 190; }
  return e;
}
