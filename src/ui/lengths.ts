/** Three Grands Prix: the same race, three lengths. And the slabs with which a season race picks one. */
import { LENGTHS, LIGHT, lapsFor, payFor, type RaceLength } from '../data/lengths';
import { CIRCUITS, circuitById } from '../track/circuits';
import type { UIHost } from './contract';
import type { Ctx } from './ctx';
import { div, el, span } from './dom';
import { mapOf } from './maps';
import { gpCircuits } from './menus';
import { nudge, pop } from './motion';
import type { Focusable, Page } from './nav';
import { H_BACK, H_OK, button, page, purse } from './parts';
import { Scene, box, brief, still } from './scenes';
import { LENGTH_NAME, lasts } from './story';

const TEXT: Record<RaceLength, { time: string; goal: string; pic: string; boxes: [string, string][] }> = {
  full: { time: '1시간 반', goal: '실제 F1과 같은 랩 수', pic: 'gp', boxes: [['2~4회', '피트'], ['변화', '날씨'], ['언제든', '이어하기']] },
  half: { time: '45분', goal: '절반만 달려도 작전은 그대로', pic: 'half', boxes: [['1~2회', '피트'], ['변화', '날씨'], ['언제든', '이어하기']] },
  light: { time: '10분', goal: '처음부터 끝까지 전력으로', pic: 'light', boxes: [['0~1회', '피트']] },
};
const range = (f: (id: string) => number) => { const v = CIRCUITS.map((c) => f(c.id)), a = Math.min(...v), b = Math.max(...v); return a === b ? String(a) : `${a}~${b}`; };
/** what a tenth place on an ordinary circuit brings, as a round figure */
const about = (l: RaceLength) => { const m = mapOf('marea'); return Math.round(payFor(lapsFor(l, m.length), m.ref, 6) / 10) * 10; };
let mem: RaceLength = 'full';

export function lengthsPage(c: Ctx): Page {
  const { host, profile: p } = c, scene = new Scene(), text = div('brf'), w = host.waiting('gp'); let now = -1; mem = p.length;
  const point = (i: number) => {
    if (i === now) return; const l = LENGTHS[i], q = TEXT[l], way = i >= now ? 1 : -1, first = now < 0; now = i; mem = l; scene.show(still(q.pic), way);
    const b = brief([l === 'light' ? '3랩 · 5랩' : range((id) => lapsFor(l, mapOf(id).length)) + '랩', q.time + '쯤'], LENGTH_NAME[l], q.goal, [...q.boxes.map(([a, k]) => box(a, k)), box(purse(about(l), 'prz__c'), '예상 상금'), box(purse(about(l), 'prz__c', 'points'), '예상 포인트')]); text.replaceChildren(b.facts, b.name, b.goal, b.prize);
    if (!first) { nudge(b.name, way * 2.4); nudge(b.goal, way * 1.6); [...b.prize.children].forEach((e, k) => pop(e, 1.12, 260 + k * 60)); }
  };
  const cards = LENGTHS.map((l, i) => {
    const img = el('img', 'card__i') as HTMLImageElement; img.alt = ''; img.src = still(TEXT[l].pic, true); img.onerror = () => img.remove();
    const e = div('card f card--len', img, span('card__t', TEXT[l].time), span('card__n', LENGTH_NAME[l])); e.dataset.in = 'u'; e.tabIndex = 0; e.setAttribute('role', 'button'); e.setAttribute('aria-label', LENGTH_NAME[l]);
    e.addEventListener('focus', () => point(i)); e.addEventListener('click', () => { host.uiSound('select'); p.length = l; c.save(); c.open(gpCircuits(c, l)); }); return e;
  });
  // a race that was left in the middle comes first
  const on = w ? resumeSlab(host, 'gp', () => c.open(lengthsPage(c))) : null, e = page('jobs lens', '그랑프리', [H_OK, H_BACK], text, purse(host.career.credits, 'purse--top'), on, div('deck deck--len', ...cards)); e.prepend(scene.el); if (host.perf?.().tier === 'low') e.classList.add('jobs--still');
  const from = LENGTHS.indexOf(mem); point(from); const me = p.players[0]; host.showCar(me.teamId, me.seat); host.stage('school');
  return { id: 'lengths', el: e, first: () => (on ? on.querySelector<HTMLElement>('.f') : cards[from]), back: () => c.main(), depth: 1.5, full: true };
}

export const ago = (t: number) => { const m = Math.max(0, (Date.now() - t) / 60000); return m < 2 ? '방금' : m < 60 ? `${Math.round(m)}분 전` : m < 1440 ? `${Math.round(m / 60)}시간 전` : `${Math.round(m / 1440)}일 전`; };
/** the race that was left: back into it, or away with it. `lead`: what stands in front of the two buttons, otherwise the race in one line */
export function resumeSlab(host: UIHost, slot: 'gp' | 'season', gone: () => void, lead?: HTMLElement): HTMLElement {
  const w = host.waiting(slot)!; let armed = false;
  const go = button('이어서 하기', () => { host.uiSound('start'); host.resumeRace(slot); }, 'btn--go'), drop = button('버리기', () => { if (!armed) { armed = true; drop.querySelector('.btn__t')!.textContent = '정말?'; host.uiSound('error'); return; } host.dropWaiting(slot); host.uiSound('back'); gone(); }, 'rsm__x');
  drop.addEventListener('blur', () => { armed = false; drop.querySelector('.btn__t')!.textContent = '버리기'; });
  const e = div('rsm', lead ?? div('rsm__f', span('rsm__l', `${w.lap}`, el('small', '', `/${w.laps}랩`)), span('', `P${w.pos}`), span('rsm__k', circuitById(w.circuitId).nameKo), span('rsm__k', ago(w.at))), go, drop); e.dataset.in = 'l'; return e;
}

/** four slabs next to each other: how long the next race of the season is */
export function lengthSlabs(host: UIHost, circuitId: string, get: () => [RaceLength, number], set: (l: RaceLength, light?: number) => void, after: () => void): HTMLElement {
  const m = mapOf(circuitId), list: [RaceLength, number][] = [['full', 0], ['half', 0], ...[...LIGHT].reverse().map((n): [RaceLength, number] => ['light', n])];
  const all = list.map(([l, n]) => {
    const laps = lapsFor(l, m.length, n), e: Focusable = div('len f', span('len__n', LENGTH_NAME[l]), span('len__t', lasts(laps, m.ref)), span('len__l', laps + '랩'), purse(payFor(laps, m.ref, 0), 'len__c'), span('len__lamp')); e.tabIndex = 0; e.setAttribute('role', 'radio'); e.setAttribute('aria-label', `${LENGTH_NAME[l]} ${laps}랩`);
    e.addEventListener('click', () => { set(l, n || undefined); host.uiSound('toggle'); sync(); after(); }); return e;
  });
  const sync = () => { const [l, n] = get(); all.forEach((e, i) => { const on = list[i][0] === l && (l !== 'light' || list[i][1] === n); e.classList.toggle('sel', on); e.setAttribute('aria-checked', String(on)); }); }; sync();
  return div('lens4', ...all);
}
