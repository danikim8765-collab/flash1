/** The start screen: the car, and under it one tile per way to play. The season comes first and largest; everything about it is behind its tile. */
import { potentialPage } from './potential';
import { total } from '../data/potential';
import { accountPage } from './account';
import { circuitById } from '../track/circuits';
import { formatTime } from '../core/math';
import { MISSIONS } from '../data/missions';
import { teamById } from '../data/teams';
import { LESSONS } from '../sim/school';
import type { Ctx } from './ctx';
import type { Stage } from './contract';
import { div, el, raw, span, type Kid } from './dom';
import { garagePage } from './garage';
import { ICON, PIC, TITLE_CUP } from './icons';
import { lengthsPage } from './lengths';
import { schoolPage } from './lessons';
import { mapSvg } from './maps';
import { duelCircuits, teamPage, timeTrialCircuits } from './menus';
import { missionsPage } from './missions';
import type { Page } from './nav';
import { H_OK, brand, page, purse, teamLogo, teamVar, tile } from './parts';

/** the tile the cursor was on when the start screen was left */
let mem = '시즌';

export function mainPage(c: Ctx): Page {
  const { host, profile: p } = c, me = p.players[0], team = teamById(me.teamId), won = host.lessons(), tt = host.records(p.ttCircuit, p.ttWet ? 'rain' : 'dry');
  let first: HTMLElement | null = null;
  const T = (at: Stage, name: string, pic: Kid, f: () => void, cls = '', live?: Kid) => {
    const e = tile(name, pic, () => { host.uiSound('select'); mem = name; f(); }, cls, live);
    e.addEventListener('focus', () => host.stage('main', { toward: at })); if (name === mem) first = e; return e;
  };
  const season = T('season', '시즌', raw(TITLE_CUP), () => c.season(), 'tile--season');
  const tiles = div('tiles', season,
    T('gp', '그랑프리', raw(mapSvg(p.circuit, { corners: false, drs: false, pad: 60 })), () => c.open(lengthsPage(c)), 'tile--gp poster--' + circuitById(p.circuit).theme),
    T('timetrial', '타임 어택', raw(PIC.watch), () => c.open(timeTrialCircuits(c)), '', tt ? formatTime(tt.best) : null),
    T('school', '라이센스', raw(PIC.cone), () => c.open(schoolPage(c)), '', div('dots', ...LESSONS.map((l) => el('i', won[l.id]?.medal ?? '')))),
    T('school', '미션', raw(ICON.chequer), () => c.open(missionsPage(c)), '', `${Object.keys(host.career.missions).length}/${MISSIONS.length}`),
    T('garage', '차고', raw(PIC.gun), () => c.open(garagePage(c)), '', purse(host.career.credits)),
    T('potential', '잠재력', raw('<svg class="pic" viewBox="0 0 56 56" fill="currentColor"><path d="M6 34 28 21 50 34V44L28 31 6 44ZM6 18 28 5 50 18V28L28 15 6 28Z"/><path fill="#ff471d" d="m16 44 12-7 12 7-12 7Z"/></svg>'), () => c.open(potentialPage(c)), '', total(host.career.potential) + '/117'),
    T('duel', '2인 대결', div('vs', span('', 'P1'), span('', 'P2')), () => c.open(duelCircuits(c))),
    div('tiles__s',
      teamVar(T('team', '팀', teamLogo(team), () => c.open(teamPage(c, 0, () => c.main())), 'tile--s tile--team'), team.id),
      T('settings', '설정', raw(PIC.sliders), () => c.settings(() => c.main()), 'tile--s'),
      T('controls', '조작', raw(PIC.pad), () => c.controls(() => c.main()), 'tile--s'),
      T('controls', '도움말', raw(PIC.help), () => c.help(() => c.main()), 'tile--s'),
      host.account ? T('settings', '계정', raw(ICON.flag), () => c.open(accountPage(c)), 'tile--s') : null));
  host.showCar(me.teamId, me.seat);
  // two records that need a word: ask when the start screen comes up
  if (host.account?.conflict && !host.account.putOff) queueMicrotask(() => c.open(accountPage(c)));
  return { id: 'main', el: page('main', null, [H_OK], brand('main__brand'), tiles), first: () => first ?? season, depth: 1 };
}
