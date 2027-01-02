/** The start screen: the car, and under it one tile per way to play. The season comes first and largest; everything about it is behind its tile. */
import { PATCHES } from '../data/patches';
import { driverId } from '../game/docs';
import { hasReadPatch } from './patchRead';
import { patchesPage } from './patches';
import { potentialPage } from './potential';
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
import type { Focusable, Page } from './nav';
import { H_OK, brand, button, page, purse, teamLogo, teamVar, tile } from './parts';

/** Return to the item that opened a page, and from the tools to the last tile. */
let mem = '시즌', lastTileName = '시즌';

export function mainPage(c: Ctx): Page {
  const { host, profile: p } = c, me = p.players[0], team = teamById(me.teamId);
  host.showCar(me.teamId, me.seat);
  if (host.account?.conflict && !host.account.putOff) return accountPage(c);
  if (!hasReadPatch(driverId(), PATCHES[0])) return patchesPage(c);

  const won = host.lessons(), tt = host.records(p.ttCircuit, p.ttWet ? 'rain' : 'dry');
  let first: HTMLElement | null = null;
  let lastTile: HTMLElement;
  const choose = (name: string, f: () => void) => () => { host.uiSound('select'); mem = name; f(); };
  const T = (at: Stage, name: string, pic: Kid, f: () => void, cls = '', live?: Kid) => {
    const e = tile(name, pic, choose(name, f), cls, live);
    e.addEventListener('focus', () => {
      lastTile = e;
      lastTileName = name;
      host.stage('main', { toward: at });
    });
    if (name === mem) first = e;
    if (name === lastTileName) lastTile = e;
    return e;
  };
  const season = T('season', '시즌', raw(TITLE_CUP), () => c.season(), 'tile--season');
  const tiles = div('tiles', season,
    T('gp', '그랑프리', raw(mapSvg(p.circuit, { corners: false, drs: false, pad: 60 })), () => c.open(lengthsPage(c)), 'tile--gp poster--' + circuitById(p.circuit).theme),
    T('timetrial', '타임 어택', raw(PIC.watch), () => c.open(timeTrialCircuits(c)), '', tt ? formatTime(tt.best) : null),
    T('school', '라이센스', raw(PIC.cone), () => c.open(schoolPage(c)), '', div('dots', ...LESSONS.map((l) => el('i', won[l.id]?.medal ?? '')))),
    T('school', '미션', raw(ICON.chequer), () => c.open(missionsPage(c)), '', `${Object.keys(host.career.missions).length}/${MISSIONS.length}`),
    T('garage', '차고', raw(PIC.gun), () => c.open(garagePage(c)), '', purse(host.career.credits)),
    T('potential', '잠재력', raw('<svg class="pic" viewBox="0 0 56 56" fill="currentColor"><path d="M6 34 28 21 50 34V44L28 31 6 44ZM6 18 28 5 50 18V28L28 15 6 28Z"/><path fill="#ff471d" d="m16 44 12-7 12 7-12 7Z"/></svg>'), () => c.open(potentialPage(c)), '', purse(host.career.points, '', 'points')),
    teamVar(T('team', '팀', teamLogo(team), () => c.open(teamPage(c, 0, c.main)), 'tile--team'), team.id),
    T('duel', '2인 대결', div('vs', span('', 'P1'), span('', 'P2')), () => c.open(duelCircuits(c))));

  const label = span('main__label');
  const tool = (name: string, icon: string, at: Stage, action: () => void): Focusable => {
    const b = button(name, choose(name, action), 'main__tool', raw(icon));
    b.setAttribute('aria-label', name);
    b.title = name;
    b.addEventListener('focus', () => { label.textContent = name; host.stage('main', { toward: at }); });
    if (name === mem) first = b;
    return b;
  };
  const tools = [
    tool('설정', PIC.sliders, 'settings', () => c.settings(c.main)),
    tool('조작', PIC.pad, 'controls', () => c.controls(c.main)),
    tool('도움말', PIC.help, 'controls', () => c.help(c.main)),
    tool('패치노트', ICON.notes, 'settings', () => c.open(patchesPage(c))),
    ...(host.account ? [tool('계정', ICON.account, 'settings', () => c.open(accountPage(c)))] : []),
  ];
  const bar = div('main__tools', label, ...tools);
  bar.dataset.in = 'd';
  tools.forEach((b, i) => {
    b.go = { left: () => tools[i - 1] ?? b, right: () => tools[i + 1] ?? b, down: () => lastTile ?? season, up: () => b };
  });
  return { id: 'main', el: page('main', null, [H_OK], brand('main__brand'), tiles, bar), first: () => first ?? season, depth: 1 };
}
