import { figure } from '../data/potential';
import type { UIHost } from './contract';
import { div, lamps, raw, setLamps, span } from './dom';
import { PIC } from './icons';

/** the pit crew of the season: how far it is trained and what a stop takes */
export function crewRow(host: UIHost) {
  const level = host.career.potential.crew, on = lamps(9, 'crw__l'); setLamps(on, level);
  return div('crw', raw(PIC.gun, 'crw__i'), span('crw__n', '피트 크루'), on, span('crw__t', figure('crew', level)));
}
