import { meanStop } from '../data/crew';
import type { UIHost } from './contract';
import { div, raw, span } from './dom';
import { PIC } from './icons';

export function crewRow(host: UIHost) {
  const level = host.career.levels.crew;
  return div(
    'crw',
    raw(PIC.gun, 'crw__i'),
    span('crw__n', '피트 정차'),
    span('crw__t', meanStop(level).toFixed(2) + '초'),
    span('crw__w', '차고 · 피트 크루'),
    span('crw__g', 'LV ' + level + ' / 4'),
  );
}
