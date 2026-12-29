import type { Assists } from '../core/types';
import { lessonById } from '../sim/school';
import { YARD } from '../track/circuits';

/** What helps the player on this drive. The settings themselves are never touched: the next drive somewhere else starts from them again. */
export function assistsFor(mode: string, circuitId: string, a: Assists, lesson?: string): Assists {
  // two people on one keyboard have no keys to spare for gears and DRS: the car does both
  const out: Assists = mode === 'duel' ? { ...a, autoGear: true, autoDrs: true }
    // a lesson switches on or off what it is about, whatever the settings say
    : mode === 'school' ? { ...a, guide: 0, autoGas: false, ...lessonById(lesson).assists } : { ...a };
  // the practice ground is there to practise steering: nobody else holds the wheel, in any mode
  if (circuitId === YARD.id) out.guide = 0;
  return out;
}
