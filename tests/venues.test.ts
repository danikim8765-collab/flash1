import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import { VENUES, creditOf, groupOf, lineOf, photoOf, tagsOf, venueGroups } from '../src/data/venues';
import { CIRCUITS, YARD, type CircuitDef } from '../src/track/circuits';
import { MAPS } from '../src/ui/gen/maps';
import { circuitHash, mapReady } from '../src/ui/maps';

const shape = (list: CircuitDef[]) => venueGroups(list).map((g) => [g.name, g.list.map((d) => d.id)]);
const base = CIRCUITS.find((d) => d.id === 'eisental')!;

it('puts the real circuits and the original ones under their own headings', () => {
  const [real, own] = shape(CIRCUITS) as [string, string[]][];
  expect(real[0]).toBe('실제'); expect(real[1]).toEqual(expect.arrayContaining(['spa', 'monza', 'silverstone', 'suzuka']));
  expect(own[0]).toBe('오리지널'); expect(own[1]).toEqual(expect.arrayContaining(['beodeul', 'marea', 'hanbit', 'eisental', 'sarab']));
  // everybody has exactly one place, and the practice ground only where it is asked for
  const all = shape([...CIRCUITS, YARD]).flatMap(([, ids]) => ids); expect([...all].sort()).toEqual([...CIRCUITS, YARD].map((d) => d.id).sort());
  expect(shape(CIRCUITS).flatMap(([, ids]) => ids)).not.toContain('yard'); expect(groupOf(YARD)).toBe('ground');
});

it('makes room for a new circuit by itself, also when nobody has written about it yet', () => {
  const measured: CircuitDef = { ...base, id: 'fresh-real', survey: 'spa' }, drawn: CircuitDef = { ...base, id: 'fresh-own' }, before = venueGroups(CIRCUITS), after = venueGroups([...CIRCUITS, measured, drawn]);
  expect(after.map((g) => g.list.length)).toEqual(before.map((g) => g.list.length + 1));
  expect(after[0].list.at(-1)).toBe(measured); expect(after[1].list.at(-1)).toBe(drawn);
  for (const d of [measured, drawn]) { expect(VENUES[d.id]).toBeUndefined(); expect(lineOf(d, 71).length).toBeGreaterThan(3); expect(photoOf(d.id)).toBe('at-' + d.id); expect(tagsOf(d, 71)).toContain('오르막'); }
  // the maps of real places name their source even before anybody has added it
  expect(creditOf(measured)).toContain('OpenStreetMap'); expect(creditOf(drawn)).toBeNull();
  // names out of the language itself are no circuits
  expect(photoOf('constructor')).toBe('at-constructor');
});

it('says something short about every circuit there is', () => {
  for (const d of [...CIRCUITS, YARD]) { expect(lineOf(d, 60).length, d.id).toBeGreaterThan(3); expect(lineOf(d, 60).length, d.id).toBeLessThan(24); }
  for (const id of Object.keys(VENUES)) expect([...CIRCUITS, YARD].some((d) => d.id === id), `${id} in VENUES is no circuit`).toBe(true);
});

it('has the large and the small version of a picture, or neither', () => {
  const has = (id: string) => ['', '-s'].map((x) => existsSync(new URL(`../public/stills/${photoOf(id)}${x}.webp`, import.meta.url)));
  for (const d of [...CIRCUITS, YARD]) { const [big, small] = has(d.id); expect(big, `${d.id}: only one of the two sizes is there, take it again with tools/stills.cjs`).toBe(small); }
  for (const id of ['spa', 'silverstone', 'monza', 'suzuka', 'beodeul', 'marea', 'hanbit', 'eisental', 'sarab', 'yard']) expect(has(id), id).toEqual([true, true]);
});

it('draws every outline without building the track first', () => {
  for (const d of [...CIRCUITS, YARD]) {
    expect(MAPS.find((m) => m.id === d.id)?.hash, `${d.id}: npx tsx src/ui/gen/make-maps.ts > /tmp/m && mv /tmp/m src/ui/gen/maps.ts`).toBe(circuitHash(d)); expect(mapReady(d.id)?.id).toBe(d.id);
  }
});
