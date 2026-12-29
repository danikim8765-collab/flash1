import type { GameMode } from '../core/types';

// All percentages below are relative changes per level, except pit error chance (points).
export const skills = {
  start:    ['스타트', '출발 헛돌림', -5],
  chase:    ['추격', '직선 추격 이득', 3],
  wake:     ['난기류', '코너 접지 손실', -7],
  defence:  ['방어', '뒤차 직선 이득', -4],
  rain:     ['빗길', '빗길 접지력', .2],
  warm:     ['타이어 예열', '새 타이어 예열 속도', 8],
  wear:     ['타이어 관리', '타이어 마모', -4],
  rescue:   ['위기 탈출', '이탈 후 자세 회복', 8],
  crew:     ['피트 크루', '평균 교체 시간', -.07],
  mistake:  ['피트 실수', '실수 확률 · 시간 손실', -.9],
  wing:     ['날개 수리', '앞날개 교체 시간', -5],
  strength: ['차체 강도', '충돌 피해', -6],
  sponsor:  ['스폰서', '상금', 2],
} as const;
export type Skill = keyof typeof skills;
export type Potential = Record<Skill, number>;
export const keys = Object.keys(skills) as Skill[];
export const levelsOf = (p?: Partial<Potential>): Potential => Object.fromEntries(keys.map(k =>
  [k, Number.isFinite(p?.[k]) ? Math.max(0, Math.min(9, Math.floor(p![k]!))) : 0])) as Potential;
export const total = (p: Potential) => keys.reduce((n, k) => n + p[k], 0);
export const cost = (level: number) => level >= 9 ? 0 : level < 3 ? 25 : level < 6 ? 50 : 85;
export const tierColor = (n: number) => n <= 3 ? '#359eff' : n <= 6 ? '#b37aff' : '#ffbf39';
export const eligible = (mode: GameMode, players: number) => players === 1 && (mode === 'gp' || mode === 'mission' || mode === 'season');
export const factor = (k: Skill, n: number) => 1 + skills[k][2] * n / 100;
export const service = (n: number) => skills.crew[2] * n;
export const errorChance = (n: number) => (9 + skills.mistake[2] * n) / 100;
export const errorLoss = (n: number) => 1 - .03 * n;
export const prize = (base: number, n: number) => Math.round(base * factor('sponsor', n));
export function figure(k: Skill, n: number) {
  if (k === 'crew') return (2.35 + service(n)).toFixed(2) + '초';
  if (k === 'mistake') return (errorChance(n) * 100).toFixed(1) + '%';
  const value = skills[k][2] * n;
  return (value > 0 ? '+' : '') + value.toFixed(1) + '%';
}
