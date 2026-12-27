import type { SeasonState } from '../ui/contract';
import type { PlayerConfig, Settings } from '../core/types';
import { PLAYER_ASSISTS } from '../sim/vehicle';
import type { CircuitDef } from '../track/circuits';

const NS = 'flash-one/';
export function load<T>(k: string): T | null { try { const v = localStorage.getItem(NS + k); return v ? (JSON.parse(v) as T) : null; } catch { return null; } }
export function save(k: string, v: unknown) { try { localStorage.setItem(NS + k, JSON.stringify(v)); } catch { /* storage full or blocked: play on without saving */ } }

export const DEFAULT_SETTINGS: Settings = {
  quality: 'auto', renderScale: 1, dynamicRes: true, targetFps: 60, shadows: true, postfx: true, motionBlur: 0.45, cameraShake: 0.6, fov: 72,
  master: 0.8, engine: 0.85, sfx: 0.85, ambience: 0.7, music: 0.55, radioVoice: false, units: 'kmh', racingLine: 'corners', hud: 'full', splitDir: 'horizontal',
  // the car accelerates by itself unless somebody asks for the pedal
  assists: { ...PLAYER_ASSISTS, autoGas: true, guide: 0.6 }, keySteer: 1, steerBy: 'keys', mouseSteer: 1, difficulty: 0,
};
export function loadSettings(): Settings {
  const s = load<Partial<Settings>>('settings') ?? {};
  const a = { ...DEFAULT_SETTINGS.assists, ...(s.assists ?? {}) };
  // saved before the gas could be automatic: whoever had turned the help down keeps their pedals
  if (s.assists && s.assists.autoGas === undefined) { a.autoGas = a.tc === 2 && a.stability >= 0.7; a.guide = !a.autoGas ? 0 : a.autoBrake ? 1 : 0.6; }
  return { ...DEFAULT_SETTINGS, ...s, assists: a };
}

export type Medal = 'gold' | 'silver' | 'bronze' | null;
export interface TimeRecord { best: number; team?: string; ghost?: GhostTrace }
/** poses at 12 Hz: x, z, yaw (quantised) */
export interface GhostTrace { hz: number; q: number[] }
export const medalTimes = (def: CircuitDef, ref: number): [number, number, number] =>
  def.medals[0] > 0 ? def.medals : [ref * 1.045, ref * 1.085, ref * 1.15].map((v) => Math.round(v * 10) / 10) as [number, number, number];
export const medalFor = (t: number, m: [number, number, number]): Medal => (t <= 0 ? null : t <= m[0] ? 'gold' : t <= m[1] ? 'silver' : t <= m[2] ? 'bronze' : null);

export const POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
export type { SeasonState };
/** a rained-on lap is a different record from a dry one */
export const ttKey = (circuit: string, weather: string) => 'tt/' + circuit + (weather === 'dry' ? '' : '/' + weather);
/** the saved season, or null when it is missing or damaged */
export function loadSeason(): SeasonState | null {
  const s = load<SeasonState>('season');
  return s && [s.rounds, s.drivers, s.teams, s.results].every(Array.isArray) && s.player && typeof s.round === 'number' && (s.done || !!s.rounds[s.round]) ? s : null;
}
export const lastPlayer = () => load<PlayerConfig>('player');
