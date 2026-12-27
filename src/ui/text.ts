/** Shared vocabulary, so a thing has the same name on every screen. */
import type { Difficulty, WeatherMode, WeatherState } from '../core/types';
import type { Compound } from '../data/teams';
import { compoundGrip } from '../sim/tyres';

export const DIFFICULTY = ['비기너', '세미프로', '프로', '레전드'] as const;
export const difficultyName = (d: Difficulty): string => DIFFICULTY[d];
export const WEATHER: Record<WeatherMode, string> = { dry: '맑음', dynamic: '랜덤', rain: '비', storm: '폭우' };
/** what a changeable race really has in store; the floor is the one in sim/weather.ts */
export const rainOdds = (chance: number) => `${Math.round(Math.max(0.35, chance) * 100)}%`;
/** forecasts are vague until the rain is close; then the pit wall counts */
export const EXACT = 100;
const count = (t: number) => { const q = Math.max(5, Math.round(t / 5) * 5); return q >= 60 ? `${Math.floor(q / 60)}:${String(q % 60).padStart(2, '0')}` : `${q}초`; };
export function skyNext(w: WeatherState): string {
  const t = w.nextChange;
  if (w.nextKind === 'rain') return t > 180 ? '비 예보' : t > EXACT ? '곧 비' : `비 ${count(t)} 전`;
  if (w.nextKind === 'dry') return t > EXACT ? '곧 갬' : `갬 ${count(t)} 전`;
  return '';
}
export const WEATHER_MODES: WeatherMode[] = ['dry', 'dynamic', 'rain', 'storm'];
export const COMPOUND_LIST: Compound[] = ['S', 'M', 'H', 'I', 'W'];
export const MEDAL_NAME = { gold: '골드', silver: '실버', bronze: '브론즈' } as const;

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
