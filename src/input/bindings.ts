import { load, save } from '../game/store';

export const actions = {
  up: '가속',
  down: '브레이크',
  left: '왼쪽',
  right: '오른쪽',
  boost: '배터리',
  drs: 'DRS',
  gearUp: '기어 +',
  gearDown: '기어 −',
  look: '뒤 보기',
  camera: '카메라',
  reset: '복귀',
  pit: '피트',
  nextTyre: '타이어',
  S: '소프트',
  M: '미디엄',
  H: '하드',
  I: '인터',
  W: '웨트',
  hud: 'HUD',
};
export type Binding = keyof typeof actions;
export type Layout = 'solo' | 'p1' | 'p2';
type MapOfKeys = Record<Binding, string[]>;
const empty = Object.fromEntries(Object.keys(actions).map((k) => [k, [] as string[]])) as MapOfKeys;
const p1 = {
  ...empty,
  up: ['KeyW'],
  down: ['KeyS'],
  left: ['KeyA'],
  right: ['KeyD'],
  boost: ['ShiftLeft', 'KeyF'],
  look: ['KeyV'],
  camera: ['KeyC'],
  reset: ['KeyR'],
  pit: ['KeyQ'],
  nextTyre: ['KeyZ'],
  hud: ['KeyH'],
};
const defaults: Record<Layout, MapOfKeys> = {
  solo: {
    ...p1,
    up: ['KeyW', 'ArrowUp'],
    down: ['KeyS', 'ArrowDown'],
    left: ['KeyA', 'ArrowLeft'],
    right: ['KeyD', 'ArrowRight'],
    boost: ['ShiftLeft', 'ShiftRight', 'KeyF'],
    drs: ['Space'],
    gearUp: ['KeyE', 'Period'],
    gearDown: ['KeyQ', 'Comma'],
    pit: ['KeyP'],
    nextTyre: [],
    S: ['Digit1'],
    M: ['Digit2'],
    H: ['Digit3'],
    I: ['Digit4'],
    W: ['Digit5'],
  },
  p1,
  p2: {
    ...empty,
    up: ['ArrowUp'],
    down: ['ArrowDown'],
    left: ['ArrowLeft'],
    right: ['ArrowRight'],
    boost: ['Slash', 'Semicolon', 'KeyL'],
    look: ['Comma'],
    camera: ['KeyM'],
    reset: ['Backspace'],
    pit: ['Enter'],
    nextTyre: ['Period'],
  },
};
const names: Record<string, string> = {
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  ShiftLeft: 'Shift',
  ShiftRight: 'RShift',
  Slash: '/',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Space: 'Space',
  Enter: 'Enter',
  Backspace: 'Backspace',
};
export const label = (code: string) => names[code] ?? code.replace(/^(Key|Digit)/, '');
const valid = (code: string) => Object.hasOwn(names, code) || /^(Key[A-Z]|Digit[0-9])$/.test(code);
export const layouts = { solo: '혼자', p1: '2인 · P1', p2: '2인 · P2' };
export const actionsFor = (l: Layout) => (Object.keys(actions) as Binding[]).filter((a) => defaults[l][a].length);
export const layoutOf = (duel: boolean, slot: number): Layout => (duel ? (slot ? 'p2' : 'p1') : 'solo');
const group = (l: Layout): Layout[] => (l === 'solo' ? ['solo'] : ['p1', 'p2']);
function read() {
  const saved = load<typeof defaults>('keys'),
    result = structuredClone(defaults);
  if (saved)
    for (const g of [group('solo'), group('p1')]) {
      const used = new Set<string>();
      if (
        g.every((l) =>
          actionsFor(l).every((a) => {
            const codes = saved[l]?.[a];
            return (
              Array.isArray(codes) &&
              codes.length &&
              codes.length <= defaults[l][a].length &&
              codes.every((k) => typeof k === 'string' && valid(k) && !used.has(k) && used.add(k))
            );
          }),
        )
      )
        for (const l of g) for (const a of actionsFor(l)) result[l][a] = saved[l][a];
    }
  return result;
}
export const bindings = read();
export let keyRevision = 0;
export const keyName = (action: Binding, l: Layout = 'solo') => label(bindings[l][action][0]);
export const actionFor = (l: Layout, code: string) => actionsFor(l).find((a) => bindings[l][a].includes(code));
/** can this key be given something to do */
export const bindable = valid;
/** a job moves from one key to another; whatever lay there comes back to the first. false: nothing may lie on that key */
export function moveKey(l: Layout, from: string, to: string): boolean {
  const a = actionFor(l, from);
  if (!a || !valid(to)) return false;
  const other = group(l).find((m) => actionFor(m, to)), b = other && actionFor(other, to)!;
  const put = (m: Layout, q: Binding, was: string, now: string) => { bindings[m][q][bindings[m][q].indexOf(was)] = now; };
  if (from !== to) { const i = bindings[l][a].indexOf(from); if (other && b) put(other, b, to, from); bindings[l][a][i] = to; }
  keyRevision++;
  save('keys', bindings);
  return true;
}
export function resetKeys(l: Layout) {
  for (const other of group(l)) bindings[other] = structuredClone(defaults[other]);
  keyRevision++;
  save('keys', bindings);
}
