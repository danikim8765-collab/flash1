/** The story in words: what the season screens and the results say about teams, rivals and years. */
import { isMe, type Goal, type News, type Offer, type Story } from '../game/saga';
import { minutesFor, type RaceLength } from '../data/lengths';
import { TEAMS, teamById } from '../data/teams';

const drivers = new Map(TEAMS.flatMap((t) => t.drivers.map((d) => [d.id, d] as const)));
/** the name people shout: the family name, which some languages put first */
export function shortOf(id: string): string { const d = drivers.get(id); if (!d) return ''; const w = d.nameKo.split(' '); return w.length < 2 ? d.nameKo : d.nat === 'JPN' ? w[0] : w[w.length - 1]; }
export const teamKo = (id: string) => teamById(id).nameKo;
export const LENGTH_NAME: Record<RaceLength, string> = { full: '그랑프리', half: '하프', light: '라이트' };
/** honest minutes, rounded the way one says them */
export function lasts(laps: number, refLap: number): string {
  const m = minutesFor(laps, refLap), r = m < 20 ? Math.max(1, Math.round(m)) : Math.round(m / 5) * 5, h = Math.floor(r / 60), q = r % 60; return h ? `${h}시간${q ? ` ${q}분` : ''}` : `${q}분`;
}
export const place = (n: number) => (n === 1 ? '우승' : n === 3 ? '포디움' : `${n}위 안`);
export function goalText(g: Goal): string {
  const when = g.left === 1 ? '다음 경기에서 ' : `남은 ${g.left}경기에서 `, n = g.times - g.done;
  return g.kind === 'beat' ? `${when}${shortOf(g.id!)}보다 앞에` : g.kind === 'points' ? `${when}10위 안 ${n > 1 ? n + '번' : '한 번'}` : `${when}${place(g.pos)}${g.left > 1 ? ' 한 번' : ''}`;
}
export interface Line { /** whose colours */ team?: string; good?: boolean; head: string; text?: string; pay?: number }
export function newsLine(n: News): Line {
  switch (n.k) {
    case 'aim': return { head: `팀 목표 ${n.pos === 1 ? '우승' : n.pos + '위'}`, text: n.ok ? '달성' : '실패', good: n.ok, pay: n.pay || undefined };
    case 'watch': return { team: n.team, head: `${teamKo(n.team)}의 관심`, text: goalText(n.goal), good: true };
    case 'courted': return { team: n.team, head: teamKo(n.team), text: '시즌 뒤 이적 제안 확정', good: true };
    case 'cold': return { team: n.team, head: teamKo(n.team), text: '관심 철회' };
    case 'rival': return { team: teamOf(n.id), head: '라이벌 등장', text: drivers.get(n.id)?.nameKo ?? '' };
    case 'duel': return { team: teamOf(n.id), head: `라이벌 ${shortOf(n.id)}`, text: `${n.mine} : ${n.theirs}`, good: n.won };
    case 'lead': return { head: '챔피언십 선두', good: true };
    case 'first': return { head: { win: '생애 첫 우승', podium: '생애 첫 포디움', points: '생애 첫 포인트' }[n.what], good: true };
    case 'record': return { head: `통산 ${n.n}승`, good: true };
    case 'teams': return { team: n.up, head: `${teamKo(n.up)} 급상승`, text: `${teamKo(n.down)} 하락`, good: true };
  }
}
export const teamOf = (id: string) => TEAMS.find((t) => t.drivers.some((d) => d.id === id))?.id;
export const WHY: Record<Offer['why'], string> = { renew: '재계약', goal: '약속한 제안', form: '새 제안', start: '데뷔 제안' };
/** where I stand in this year's championship; 0 = nobody has a point yet */
export function standing(st: Story): { pos: number; points: number; wins: number } { const t = [...st.season.drivers].sort((a, b) => b.points - a.points || b.wins - a.wins), i = t.findIndex((d) => isMe(d.id)); return { pos: st.season.round ? i + 1 : 0, points: t[i]?.points ?? 0, wins: t[i]?.wins ?? 0 }; }
