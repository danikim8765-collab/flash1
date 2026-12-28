import { meanStop } from '../data/crew';
import type { UIHost } from './contract';
import { div, lamps, raw, setLamps, span } from './dom';
import { PIC } from './icons';

/** the pit crew of the season: how far it is trained and what a stop takes */
export function crewRow(host: UIHost) {
  const level = host.career.levels.crew, on = lamps(4, 'crw__l'); setLamps(on, level);
  return div('crw', raw(PIC.gun, 'crw__i'), span('crw__n', '피트 크루'), on, span('crw__t', meanStop(level).toFixed(2) + '초'));
}
