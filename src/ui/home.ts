/** The start screen: what one is pointing at fills it. The season stands in the garage with one's own car, everything else is a picture of itself. */
import { CIRCUITS, circuitById } from '../track/circuits';
import { formatTime } from '../core/math';
import { MISSIONS } from '../data/missions';
import { teamById } from '../data/teams';
import { LESSONS } from '../sim/school';
import type { Ctx } from './ctx';
import type { Stage } from './contract';
import { div, el, lamps, raw, setLamps, span, type Kid } from './dom';
import { garagePage } from './garage';
import { PIC } from './icons';
import { lengthsPage } from './lengths';
import { schoolPage } from './lessons';
import { mapSvg } from './maps';
import { duelPage, teamPage, timeTrialPage } from './menus';
import { missionsPage } from './missions';
import { nudge, pop } from './motion';
import type { Page } from './nav';
import { H_OK, brand, page, purse, teamLogo, teamVar, tile } from './parts';
import { Scene, brief, still } from './scenes';
import { LENGTH_NAME, shortOf, standing, teamKo } from './story';

/** a figure in a black box, the same as the prizes of a mission */
export const box = (big: Kid, small: Kid, cls = '') => div('prz box ' + cls, div('prz__x', span('prz__t', big), span('prz__k', small)));
interface Way { id: string; name: string; cls: string; /** '' = one's own car in the garage */ pic: string; card?: string; facts: string[]; title?: string; goal: string; boxes: () => HTMLElement[]; stage: Stage; press: () => void; live?: Kid }
let mem = 'season';

export function mainPage(c: Ctx): Page {
  const { host, profile: p } = c, st = host.story(), me = p.players[0], cr = host.career, scene = new Scene(), text = div('brf');
  const sun = host.waiting('season'), gp = host.waiting('gp'), done = LESSONS.filter((l) => host.lessons()[l.id]?.medal).length, tt = host.records(p.ttCircuit, p.ttWet ? 'rain' : 'dry');
  const s = st?.season, next = st?.phase === 'race' ? s!.rounds[s!.round] : null, at = st ? standing(st) : null, v = st?.rival;
  const season: Way = {
    id: 'season', name: '시즌', cls: 'card--season', pic: '', card: still('at-' + (next ?? s?.rounds[0] ?? CIRCUITS[0].id), true), stage: 'season', press: () => c.season(),
    title: `${st?.phase === 'sign' ? st.year + 1 : st?.year ?? 2027} 시즌`,
    facts: !st ? ['신인 드라이버'] : next ? [`${s!.round + 1}라운드`, circuitById(next).nameKo] : st.phase === 'gala' ? ['시즌 종료'] : ['계약 시즌'],
    goal: !st ? '작은 팀에서 시작해 챔피언까지' : sun ? `달리던 경기가 기다리는 중` : next ? (st.goal ? `${teamKo(st.goal.team)}의 관심` : '다음 경기로') : st.phase === 'gala' ? '챔피언 시상식' : `${st.offers.length}팀의 제안`,
    boxes: () => !st || !at ? [box('2027', '데뷔'), box('4', '팀 제안'), box('∞', '이어지는 시즌')] : [
      ...(sun ? [box(`${sun.lap}/${sun.laps}`, '이어서 하기', 'prz--me')] : []), box(at.pos ? `P${at.pos}` : '-', '순위'), box(String(at.points), '점수'), ...(at.wins ? [box(String(at.wins), '우승')] : []), ...(v ? [box(`${v.mine}:${v.theirs}`, `라이벌 ${shortOf(v.id)}`)] : [])],
    live: s && st!.phase === 'race' ? (() => { const l = lamps(s.rounds.length); setLamps(l, s.round); return l; })() : null,
  };
  const ways: Way[] = [season,
    { id: 'gp', name: '그랑프리', cls: 'card--gp', pic: 'gp', stage: 'gp', facts: ['한 경기'], goal: '서킷도 길이도 마음대로', press: () => c.open(lengthsPage(c)), boxes: () => [...(gp ? [box(`${gp.lap}/${gp.laps}`, '이어서 하기', 'prz--me')] : []), box('1시간 반', LENGTH_NAME.full), box('45분', LENGTH_NAME.half), box('10분', LENGTH_NAME.light)] },
    { id: 'tt', name: '타임 어택', cls: '', pic: 'free', stage: 'timetrial', facts: ['혼자', circuitById(p.ttCircuit).nameKo], goal: '내 최고 기록과의 승부', press: () => c.open(timeTrialPage(c)), boxes: () => [box(tt ? formatTime(tt.best) : '-:--.---', '베스트')] },
    { id: 'missions', name: '미션', cls: '', pic: 'pass', stage: 'school', facts: ['장면 하나'], goal: '경기의 한순간만 골라서', press: () => c.open(missionsPage(c)), boxes: () => [box(`${Object.keys(cr.missions).length}/${MISSIONS.length}`, '완료')] },
    { id: 'garage', name: '차고', cls: '', pic: '', card: still('tyres', true), stage: 'main', facts: ['부품', '도색'], goal: '재화로 차를 바꾸는 곳', press: () => c.open(garagePage(c)), boxes: () => [box(`${cr.parts.length}`, '가진 부품')] },
    { id: 'school', name: '라이센스', cls: '', pic: 'line', stage: 'school', facts: ['레슨 7개'], goal: '운전을 처음부터', press: () => c.open(schoolPage(c)), boxes: () => [box(`${done}/${LESSONS.length}`, '통과')] },
    { id: 'duel', name: '2인 대결', cls: '', pic: 'ace', stage: 'duel', facts: ['한 화면'], goal: '둘이 같은 차로', press: () => c.open(duelPage(c)), boxes: () => [] },
    { id: 'team', name: '팀', cls: 'card--team', pic: '', stage: 'team', facts: ['그랑프리', '타임 어택'], goal: '시즌 밖에서 탈 차', press: () => c.open(teamPage(c, 0, () => c.main())), boxes: () => [] },
  ];
  let now = -1;
  const point = (i: number) => {
    if (i === now) return; const q = ways[i], way = i >= now ? 1 : -1, first = now < 0; now = i; mem = q.id;
    const own = q.id === 'season' && s ? s.player : me; host.showCar(own.teamId, own.seat); host.stage(q.stage === 'team' || q.id === 'garage' ? 'home' : q.id === 'season' ? 'home' : q.stage, q.id === 'garage' ? { toward: 'garage' } : undefined);
    scene.show(q.pic && still(q.pic), way); const b = brief(q.facts, q.title ?? q.name, q.goal, q.boxes()); text.replaceChildren(b.facts, b.name, b.goal, b.prize);
    if (!first) { nudge(b.name, way * 2.4); nudge(b.goal, way * 1.6); [...b.prize.children].forEach((e, k) => pop(e, 1.12, 260 + k * 60)); }
  };
  const cards = ways.map((q, i) => {
    const img = el('img', 'card__i') as HTMLImageElement; img.alt = ''; img.decoding = 'async'; img.src = q.card ?? still(q.pic || 'at-' + CIRCUITS[0].id, true); img.onerror = () => img.remove();
    const e = div(`card f ${q.cls}`, q.id === 'team' ? null : img, q.id === 'team' ? teamLogo(teamById(me.teamId), undefined, 'card__logo') : null, q.live ? span('card__live', q.live) : null, span('card__n', q.name)); if (q.id === 'team') teamVar(e, me.teamId);
    e.tabIndex = 0; e.setAttribute('role', 'button'); e.setAttribute('aria-label', q.name); e.addEventListener('focus', () => point(i)); e.addEventListener('click', () => { host.uiSound('select'); mem = q.id; q.press(); }); return e;
  });
  const S = (name: string, pic: Kid, f: () => void) => { const e = tile(name, pic, () => { host.uiSound('select'); f(); }, 'tile--s'); return e; };
  const deck = div('deck', cards[0], cards[1], div('deck__g', ...cards.slice(2)), div('deck__s', S('설정', raw(PIC.sliders), () => c.settings(() => c.main())), S('조작', raw(PIC.pad), () => c.controls(() => c.main())), S('도움말', raw(PIC.help), () => c.help(() => c.main())))); for (const q of cards) q.dataset.in = 'u'; void mapSvg;
  const e = page('main home', null, [H_OK], text, brand('main__brand'), purse(cr.credits, 'purse--top'), deck); e.prepend(scene.el); if (host.perf?.().tier === 'low') e.classList.add('jobs--still');
  const from = Math.max(0, ways.findIndex((q) => q.id === mem)); point(from);
  const out: Page = { id: 'main', el: e, first: () => cards[from], depth: 1 }; Object.defineProperty(out, 'full', { get: () => scene.covers }); return out;
}
