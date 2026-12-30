/** Missions: fifteen scenes to drive into, and what one of them was worth. */
import { span } from './dom';
import { prize as sponsored } from '../data/potential';
import { garagePage } from './garage';
import { formatTime } from '../core/math';
import { MISSIONS, payout, ranks, showMark, showScore, type Mission, type MissionRun } from '../sim/mission';
import { circuitById } from '../track/circuits';
import type { Ctx } from './ctx';
import { finalePage, type FinaleView } from './finale';
import { player } from './menus';
import type { Page } from './nav';
import { button, purse } from './parts';
import { bestOf, prize, scenesPage, type SceneItem } from './scenes';

const SKY: Partial<Record<Mission['weather'], string>> = { rain: '비', storm: '폭우', dynamic: '소나기' };
let at = '';

export function missionsPage(c: Ctx): Page {
  const { host } = c, w = host.career;
  const rewards = (n: number) => span('mission-pay', purse(n, 'prz__p', 'points'), purse(sponsored(n, w.potential.sponsor), 'prz__p'));
  return scenesPage(c, {
    id: 'missions', title: '미션', ok: '시작', groups: [{ name: '초급' }, { name: '중급' }, { name: '고급' }], at, moved: (id) => { at = id; }, top: purse(w.credits, 'purse--top'), back: c.main,
    items: MISSIONS.map((m): SceneItem => {
      const have = w.missions[m.id], best = w.times[m.id];
      return {
        id: m.id, name: m.name, group: m.tier, circuitId: m.circuitId, medal: have, goal: m.goal,
        facts: [circuitById(m.circuitId).nameKo, m.to ? '1번 코너까지' : m.id === 'survive' ? m.cars + '대' : m.laps + '랩', SKY[m.weather] ?? ''].filter(Boolean),
        prize: () => [...ranks.map((r, i) => prize(r, showMark(m, i), rewards(payout(m, r, have)), !!have && ranks.indexOf(have) <= i)), ...(best !== undefined && have ? [bestOf(showScore(m, best))] : [])],
        press: () => { host.uiSound('start'); host.startRace({ mission: m.id, mode: 'mission', circuitId: m.circuitId, laps: m.laps, weather: m.weather, difficulty: m.difficulty, grid: m.grid, cars: m.cars, players: [{ ...player(c, 0), compound: m.compound }] }); },
      };
    }),
  });
}

export function missionFinale(c: Ctx, run: MissionRun, won: { training: number; earned: number; best: boolean; before: number } | null): FinaleView {
  const { host } = c, r = run.result!, m = run.mission, last = m.marks[2], again = () => { host.uiSound('start'); host.restart(); };
  const list = () => { host.uiSound('back'); host.quitToMenu(); }, shop = button('차고', () => { host.uiSound('select'); host.quitToMenu(); c.open(garagePage(c)); });
  const figure = !r.medal ? null : m.by === 'time' ? { label: '기록', value: r.time, show: formatTime, from: r.time + 2.4 } : m.by === 'place' ? { label: run.session.cars.length + '대 중', text: r.score + '위' } : m.by === 'count' ? { label: '추월', value: r.score, show: (v: number) => Math.round(v) + '대', from: 0 } : { label: r.score >= 0 ? '승리' : '2위', value: r.score, show: (v: number) => (v < 0 ? '−' : '+') + Math.abs(v).toFixed(2) + '초', from: r.score + 2 };
  const near: [string, string] | undefined = r.medal ? undefined : m.by === 'time' && r.time > last ? ['+' + (r.time - last).toFixed(2), '브론즈까지'] : m.by === 'place' && r.score > last && r.score - last < 4 ? [r.score - last + '계단', '브론즈까지'] : m.by === 'count' && r.score < last ? [last - r.score + '대', '브론즈까지'] : m.by === 'gap' && r.score < last && r.score > -20 ? [(last - r.score).toFixed(2) + '초', '브론즈까지'] : undefined;
  return finalePage(c, {
    tier: r.medal, what: m.name, best: !!won?.best, earned: won?.earned ?? 0, training: won?.training, reason: r.reason || undefined, figure, near,
    acts: r.medal ? [button('미션', list, 'btn--main'), button('다시', again), shop] : [button('다시 도전', again, 'btn--main'), button('미션', list)],
    back: list, again,
  });
}
