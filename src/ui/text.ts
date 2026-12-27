/** Shared vocabulary, so a thing has the same name on every screen. */
import type { Difficulty, WeatherMode, WeatherState } from '../core/types';
import type { Compound } from '../data/teams';
import { compoundGrip } from '../sim/tyres';

export const DIFFICULTY: { name: string; note: string }[] = [
  { name: '입문', note: '앞선 차들이 너무 멀어지지 않게 기다려 준다. 트랙을 익히기 좋다.' },
  { name: '보통', note: '실수 없이 달리면 앞줄에서 다툴 수 있다.' },
  { name: '프로', note: '틈을 보이면 바로 들어온다. 타이어 관리가 필요하다.' },
  { name: '레전드', note: '모든 차가 한계로 달린다. 한 번의 실수가 순위다.' },
];
export const difficultyName = (d: Difficulty) => DIFFICULTY[d].name;
export const WEATHER: Record<WeatherMode, { name: string; note: string }> = {
  dry: { name: '맑음', note: '끝까지 마른 노면. 순수한 속도 싸움.' },
  dynamic: { name: '오락가락', note: '언제 비가 올지 모른다. 예보를 보고 피트를 정한다.' },
  rain: { name: '비', note: '젖은 채로 출발한다. 인터가 기본.' },
  storm: { name: '폭우', note: '앞차의 물보라에 시야가 사라진다. 웨트 필수.' },
};
/** what a changeable race really has in store; the floor is the one in sim/weather.ts */
export const rainOdds = (chance: number) => `비 올 확률 ${Math.round(Math.max(0.35, chance) * 100)}%`;
/** forecasts are vague until the rain is close; then the pit wall counts */
export const EXACT = 100;
const count = (t: number) => { const q = Math.max(5, Math.round(t / 5) * 5); return q >= 60 ? `${Math.floor(q / 60)}:${String(q % 60).padStart(2, '0')}` : `${q}초`; };
export function skyNext(w: WeatherState): string {
  const t = w.nextChange;
  if (w.nextKind === 'rain') return t > 180 ? '비 예보' : t > EXACT ? '곧 비' : `비까지 ${count(t)}`;
  if (w.nextKind === 'dry') return t > EXACT ? '그칠 예보' : `그칠 때까지 ${count(t)}`;
  return w.rain > 0.05 ? '계속 내림' : '비 소식 없음';
}
export const WEATHER_MODES: WeatherMode[] = ['dry', 'dynamic', 'rain', 'storm'];
export const COMPOUND_NOTE: Record<Compound, string> = {
  S: '가장 빠르고 가장 먼저 닳는다', M: '무난한 속도, 무난한 수명', H: '느리지만 오래 버틴다', I: '젖은 노면, 약한 비', W: '물이 고인 노면, 강한 비',
};
export const COMPOUND_LIST: Compound[] = ['S', 'M', 'H', 'I', 'W'];
export const MEDAL_NAME = { gold: '금메달', silver: '은메달', bronze: '동메달' } as const;

export function skyName(w: WeatherState, night: boolean): string {
  if (w.rain > 0.72) return '폭우';
  if (w.rain > 0.3) return '비';
  if (w.rain > 0.05) return '약한 비';
  if (w.cloud > 0.62) return '흐림';
  return night ? '맑은 밤' : '맑음';
}
export type Tread = 'slick' | 'I' | 'W';
/** which kind of tyre the road wants right now */
export function wantedTread(wetLine: number): Tread {
  const s = compoundGrip('M', wetLine), i = compoundGrip('I', wetLine), w = compoundGrip('W', wetLine);
  return s >= i && s >= w ? 'slick' : i >= w ? 'I' : 'W';
}
const cross = (f: (w: number) => boolean) => { let a = 0, b = 1; for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (f(m)) b = m; else a = m; } return b; };
/** wetness where inters beat slicks, and where full wets beat inters */
export const CROSS_INTER = cross((w) => compoundGrip('I', w) > compoundGrip('M', w));
export const CROSS_WET = cross((w) => compoundGrip('W', w) > compoundGrip('I', w));
export const treadOf = (c: Compound): Tread => (c === 'I' ? 'I' : c === 'W' ? 'W' : 'slick');

/** Korean particle picking: josa('인터', '을', '를') */
export function josa(word: string, withFinal: string, without: string): string {
  const c = word.charCodeAt(word.length - 1);
  // ㄹ takes 로, not 으로
  if (withFinal === '으로' && ((c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 === 8) || /[178LR]$/i.test(word))) return word + without;
  if (c >= 0xac00 && c <= 0xd7a3) return word + ((c - 0xac00) % 28 ? withFinal : without);
  if (/[0-9]$/.test(word)) return word + ('013678'.includes(word.slice(-1)) ? withFinal : without);
  return word + (/[LMNR]$/i.test(word) ? withFinal : without);
}
export const gapText = (t: number) => (t >= 60 ? `+${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}` : `+${t.toFixed(t >= 10 ? 1 : 3)}`);
export const signed = (t: number, d = 3) => (t < 0 ? '−' : '+') + Math.abs(t).toFixed(d);
export const kmh = (ms: number, units: 'kmh' | 'mph') => Math.round(ms * (units === 'mph' ? 2.23694 : 3.6));
