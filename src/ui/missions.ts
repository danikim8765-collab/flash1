/** Missions: the scene one is about to drive fills the screen, all of them lie along the lower edge. Standing on a card shows it, pressing it starts it. */
import { garagePage } from './garage';
import { formatTime } from '../core/math';
import { MISSIONS, payout, ranks, showMark, showScore, type Mission, type MissionRun } from '../sim/mission';
import { circuitById } from '../track/circuits';
import type { Ctx } from './ctx';
import { div, el, reducedMotion, span } from './dom';
import { finalePage, type FinaleView } from './finale';
import { GLIDE, nudge, pop } from './motion';
import { player } from './menus';
import type { Page } from './nav';
import { button, disc, H_BACK, page, purse, type Hint } from './parts';

export const TIERS = ['초급', '중급', '고급'];
const SKY: Partial<Record<Mission['weather'], string>> = { rain: '비', storm: '폭우', dynamic: '소나기' };
/** pictures of the missions, taken in the game itself (tools/stills.cjs) */
export const still = (id: string, small = false) => `${import.meta.env.BASE_URL}stills/${id}${small ? '-s' : ''}.webp`;
let current = 0;

/** a picture as large as the screen; the next one is drawn in over it along the slant, from the side one is heading for */
class Scene {
  readonly el = div('scene'); private at = ''; private n = 0;
  show(src: string, way: 1 | -1) {
    if (src === this.at) return; this.at = src; const my = ++this.n, img = el('img', 'scene__i') as HTMLImageElement; img.alt = ''; img.decoding = 'async'; img.src = src;
    const put = () => {
      if (my !== this.n) return; const win = div('scene__w', div('scene__s', img)), old = [...this.el.children]; this.el.append(win);
      if (old.length && !reducedMotion()) {
        const o = { duration: 460, easing: GLIDE, fill: 'backwards' as const }; win.animate([{ transform: `translateX(${way * 112}%) skewX(-12deg)` }, { transform: 'translateX(0) skewX(-12deg)' }], o); win.firstElementChild!.animate([{ transform: `skewX(12deg) translateX(${-way * 92}%)` }, { transform: 'skewX(12deg) translateX(0)' }], o);
      }
      setTimeout(() => old.forEach((e) => e.remove()), old.length ? 480 : 0);
    };
    img.decode().then(put, () => { img.remove(); put(); });
  }
}

export function missionsPage(c: Ctx): Page {
  const { host } = c, w = host.career, scene = new Scene(), me = c.profile.players[0];
  const name = el('h2', 'brf__n'), goal = div('brf__g'), facts = div('brf__f'), prize = div('brf__p'), box = div('brf', facts, name, goal, prize), reel = div('reel__in');
  const start = (m: Mission) => { host.uiSound('start'); host.startRace({ mission: m.id, mode: 'mission', circuitId: m.circuitId, laps: m.laps, weather: m.weather, difficulty: m.difficulty, grid: m.grid, cars: m.cars, players: [{ ...player(c, 0), compound: m.compound }] }); };
  const fill = (m: Mission) => {
    const have = w.missions[m.id], best = w.times[m.id];
    facts.replaceChildren(...[circuitById(m.circuitId).nameKo, m.to ? '1번 코너까지' : m.id === 'survive' ? m.cars + '대' : m.laps + '랩', SKY[m.weather]].filter(Boolean).map((t) => span('', t)));
    name.textContent = m.name; goal.textContent = m.goal;
    prize.replaceChildren(...[0, 1, 2].map((i) => { const r = ranks[i], got = !!have && ranks.indexOf(have) <= i; return div('prz' + (got ? ' is-won' : ''), disc(r), div('prz__x', span('prz__t', showMark(m, i)), purse(payout(m, r, have), 'prz__p'))); }),
      ...(best !== undefined && have ? [div('prz prz--me', div('prz__x', span('prz__t', showScore(m, best)), span('prz__k', '베스트')))] : []));
  };
  let first = true;
  const slide = (e: HTMLElement) => { const view = reel.parentElement!.clientWidth, all = reel.scrollWidth, x = Math.max(Math.min(0, view - all), Math.min(0, view * .42 - e.offsetLeft - e.offsetWidth / 2)); reel.style.transform = `translateX(${x}px)`; };
  const cards = MISSIONS.map((m, i) => {
    const have = w.missions[m.id], img = el('img', 'card__i') as HTMLImageElement; img.alt = ''; img.decoding = 'async'; img.src = still(m.id, true); img.onerror = () => img.remove();
    const e = div('card f poster--' + circuitById(m.circuitId).theme, img, span('card__n', m.name), have ? disc(have) : null); e.tabIndex = 0; e.setAttribute('role', 'button'); e.setAttribute('aria-label', m.name);
    e.addEventListener('click', () => start(m));
    e.addEventListener('focus', () => {
      const way = i >= current ? 1 : -1, moved = i !== current || first; current = i; scene.show(still(m.id), way); slide(e); if (!moved) return; fill(m);
      if (!first) { nudge(name, way * 2.4); nudge(goal, way * 1.6); [...prize.children].forEach((q, k) => pop(q, 1.12, 260 + k * 60)); } first = false;
      // the next one is on its way before anybody asks for it
      for (const k of [i + way, i - way]) if (MISSIONS[k]) new Image().src = still(MISSIONS[k].id);
    });
    return e;
  });
  TIERS.forEach((t, k) => { const of = MISSIONS.map((m, i) => (m.tier === k ? i : -1)).filter((i) => i >= 0), won = of.filter((i) => w.missions[MISSIONS[i].id]).length; reel.append(div('reel__g', div('reel__t', t, span('reel__c', won + '/' + of.length)), div('reel__r', ...of.map((i) => cards[i])))); });
  const el_ = page('jobs', '미션', [[['Enter'], 'A', '시작'] as Hint, H_BACK], box, div('reel', reel), purse(w.credits, 'purse--top')); el_.prepend(scene.el);
  host.showCar(me.teamId, me.seat); host.stage('school');
  fill(MISSIONS[current]); scene.show(still(MISSIONS[current].id), 1); requestAnimationFrame(() => slide(cards[current]));
  return { id: 'missions', el: el_, first: () => cards[current], start: () => start(MISSIONS[current]), back: c.main, depth: 2, full: true };
}

export function missionFinale(c: Ctx, run: MissionRun, won: { earned: number; best: boolean; before: number } | null): FinaleView {
  const { host } = c, r = run.result!, m = run.mission, last = m.marks[2], again = () => { host.uiSound('start'); host.restart(); };
  const list = () => { host.uiSound('back'); host.quitToMenu(); }, shop = button('차고', () => { host.uiSound('select'); host.quitToMenu(); c.open(garagePage(c)); });
  const figure = !r.medal ? null : m.by === 'time' ? { label: '기록', value: r.time, show: formatTime, from: r.time + 2.4 } : m.by === 'place' ? { label: run.session.cars.length + '대 중', text: r.score + '위' } : m.by === 'count' ? { label: '추월', value: r.score, show: (v: number) => Math.round(v) + '대', from: 0 } : { label: r.score >= 0 ? '승리' : '2위', value: r.score, show: (v: number) => (v < 0 ? '−' : '+') + Math.abs(v).toFixed(2) + '초', from: r.score + 2 };
  const near: [string, string] | undefined = r.medal ? undefined : m.by === 'time' && r.time > last ? ['+' + (r.time - last).toFixed(2), '브론즈까지'] : m.by === 'place' && r.score > last && r.score - last < 4 ? [r.score - last + '계단', '브론즈까지'] : m.by === 'count' && r.score < last ? [last - r.score + '대', '브론즈까지'] : m.by === 'gap' && r.score < last && r.score > -20 ? [(last - r.score).toFixed(2) + '초', '브론즈까지'] : undefined;
  return finalePage(c, {
    tier: r.medal, what: m.name, best: !!won?.best, earned: won?.earned ?? 0, reason: r.reason || undefined, figure, near,
    acts: r.medal ? [button('미션', list, 'btn--main'), button('다시', again), shop] : [button('다시 도전', again, 'btn--main'), button('미션', list)],
    back: list, again,
  });
}
