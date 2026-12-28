import { garagePage } from './garage';
import { formatTime } from '../core/math';
import { keyName } from '../input/bindings';
import { MISSIONS, payout, ranks, type MissionRun } from '../sim/mission';
import { circuitById } from '../track/circuits';
import type { Ctx } from './ctx';
import { div, el, raw, span } from './dom';
import { mapSvg } from './maps';
import { player } from './menus';
import type { Page } from './nav';
import { finalePage, type FinaleView } from './finale';
import { button, goButton, H_BACK, H_OK, page } from './parts';
import { MEDAL_NAME, WEATHER } from './text';

const tiers = ['초급', '중급', '고급'];
let current = 0;
export function missionsPage(c: Ctx): Page {
  const { host } = c,
    detail = div('jobDetail'),
    wallet = host.career;
  const rows = MISSIONS.map((m, i) => {
    const medal = wallet.missions[m.id];
    const row = button(
      m.name,
      () => {
        current = i;
        start.focus();
      },
      'jobRow',
      span('jobBest', medal ? MEDAL_NAME[medal] : '–'),
    );
    row.addEventListener('focus', () => {
      current = i;
      const extra = m.id === 'battery' ? ' · 배터리 ' + keyName('boost') : m.id === 'pit' ? ' · 피트 ' + keyName('pit') : '';
      const track = circuitById(m.circuitId);
      detail.replaceChildren(
        raw(mapSvg(m.circuitId, { corners: false, drs: false, pad: 50 }), 'jobMap'),
        div('careerTag', track.nameKo + '   /   ' + WEATHER[m.weather] + '   /   ' + m.laps + '랩' + extra),
        el('h2', 'lsn__name', m.name),
        div('briefHow', m.goal),
        div('jobHint', m.hint),
        div(
          'jobPay',
          ...ranks.map((r, j) => div(r, span('', MEDAL_NAME[r]), formatTime(m.times[j]), span('', '+' + payout(m, r, wallet.lastMissionWin) + ' CR'))),
        ),
        div('jobHint', wallet.lastMissionWin === m.id ? '연속 보상 25% · 다른 미션 성공 시 복원' : '페널티 포함 제한 시간 · 연속 성공 시 다음 보상 25%'),
      );
    });
    return row;
  });
  const start = goButton('미션 시작', () => {
    const m = MISSIONS[current];
    host.uiSound('start');
    host.startRace({ ...m, mission: m.id, mode: 'mission', players: [{ ...player(c, 0), compound: m.compound }] });
  });
  const list = div('jobList', ...tiers.flatMap((n, i) => [div('careerTag', n), ...rows.slice(2 * i, 2 * i + 2)]));
  const me = c.profile.players[0];
  host.showCar(me.teamId, me.seat);
  host.stage('school');
  return {
    id: 'missions',
    el: page('jobs', '미션', [H_OK, H_BACK], list, detail, div('jobStart', start), div('bank', wallet.credits + ' CR')),
    first: () => rows[current],
    start: () => start.click(),
    back: c.main,
    pane: [110, 0, 0.91],
    depth: 2,
  };
}

export function missionFinale(c: Ctx, run: MissionRun, won: { earned: number; best: boolean; before: number } | null): FinaleView {
  const { host } = c, r = run.result!, m = run.mission, last = m.times[2], again = () => { host.uiSound('start'); host.restart(); };
  const list = () => { host.uiSound('back'); host.quitToMenu(); }, shop = button('차고', () => { host.uiSound('select'); host.quitToMenu(); c.open(garagePage(c)); });
  return finalePage(c, {
    tier: r.medal, what: m.name, best: !!won?.best && won.before > 0, earned: won?.earned ?? 0, reason: r.reason || undefined,
    figure: r.medal ? { label: '기록', value: r.time, show: formatTime, from: r.time + 2.4 } : null,
    near: !r.medal && r.time > last ? ['+' + (r.time - last).toFixed(2), '브론즈까지'] : undefined,
    acts: r.medal ? [button('미션', list, 'btn--main'), button('다시', again), shop] : [button('다시 도전', again, 'btn--main'), button('미션', list)],
    back: list, again,
  });
}
