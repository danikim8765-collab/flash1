/** Settings and controls pages. The right side of the settings page stays open so changes show live on the picture. */
import { actions, actionsFor, bindable, bindings, moveKey, resetKeys, type Layout } from '../input/bindings';
import { requestTilt } from '../input/tilt';
import { codeOf } from '../input/input';
import type { Assists, DeviceSpec, Settings } from '../core/types';
import { DEFAULT_SETTINGS } from '../game/store';
import type { Ctx } from './ctx';
import { Txt, div, lamps, raw, reducedMotion, setLamps, span } from './dom';
import { SNAP, nudge, pop } from './motion';
import type { Focusable, Page } from './nav';
import { H_BACK, button, choice, hands, page, slider, toggle, type Hint, type Row } from './parts';
import { SPEC_NAME } from './spec';
import { difficultyName } from './text';

const pct = (v: number) => `${Math.round(v * 100)}%`;
const QUALITY: Record<Settings['quality'], string> = { auto: '자동', low: '낮음', medium: '중간', high: '높음', ultra: '최고' };
/** one-press driving help levels */
export const PRESET: { name: string; a: Assists }[] = [
  { name: '이지', a: { steer: 1, abs: true, tc: 2, stability: 0.9, autoGear: true, guide: 1, autoGas: true, autoBrake: true, autoDrs: true } },
  { name: '노멀', a: { steer: 1, abs: true, tc: 2, stability: 0.75, autoGear: true, guide: 0.6, autoGas: true, autoBrake: false, autoDrs: true } },
  { name: '하드', a: { steer: 0.8, abs: true, tc: 1, stability: 0.4, autoGear: true, guide: 0, autoGas: false, autoBrake: false, autoDrs: false } },
  { name: '리얼', a: { steer: 0.6, abs: false, tc: 0, stability: 0.1, autoGear: false, guide: 0, autoGas: false, autoBrake: false, autoDrs: false } },
];
/** shifting by hand is a choice of its own: it goes with every level, only the last one insists on it */
export const presetOf = (a: Assists) => PRESET.findIndex((p, i) => (Object.keys(p.a) as (keyof Assists)[]).every((k) => p.a[k] === a[k] || (k === 'autoGear' && i < 3)));
let keptAuto = true;
/** what choosing a level changes; the gearbox stays as the player had it */
export function presetAssists(i: number, now: Assists): Assists {
  const from3 = presetOf(now) === 3; if (i === 3 && !from3) keptAuto = now.autoGear;
  return { ...PRESET[i].a, autoGear: i === 3 ? false : from3 ? keptAuto : now.autoGear };
}
export function gearRow(c: Ctx, again: () => void): Row {
  const { host } = c;
  return choice(host, { label: '기어', values: [true, false], get: () => host.settings.assists.autoGear, set: (v) => { host.updateSettings({ assists: { ...host.settings.assists, autoGear: v } }); again(); }, show: (v) => (v ? '자동' : '수동, 내림은 자동') });
}

/** how much the car does by itself: a name, and pictures of what is left to the player */
export function modeRow(c: Ctx, again: () => void): Row {
  const { host } = c, now = () => presetOf(host.settings.assists);
  return choice(host, { label: '주행 모드', values: now() < 0 ? [0, 1, 2, 3, -1] : [0, 1, 2, 3], get: now, set: (v) => { if (v >= 0) host.updateSettings({ assists: presetAssists(v, host.settings.assists) }); again(); },
    show: (v) => span('picv', v < 0 ? '커스텀' : PRESET[v].name, hands(v < 0 ? host.settings.assists : PRESET[v].a, 'hands hands--s')), aria: (v) => (v < 0 ? '커스텀' : PRESET[v].name) });
}
const STEER: Record<Settings['steerBy'], string> = { keys: '키보드', mouse: '마우스' };
export function steerRow(c: Ctx, again: () => void): Row {
  const { host } = c;
  if (c.touchOnly) return choice(host, {
    label: '조향', values: ['bar', 'wheel', 'tilt'] as const, get: () => host.settings.touchSteer,
    set: touchSteer => {
      if (touchSteer === 'tilt') void requestTilt();
      host.updateSettings({ touchSteer });
      again();
    },
    show: v => ({ bar: '터치 바', wheel: '휠', tilt: '기울기' })[v],
  });
  return choice(host, { label: '조향', values: ['keys', 'mouse'] as const, get: () => host.settings.steerBy, set: (v) => { host.updateSettings({ steerBy: v }); again(); }, show: (v) => STEER[v] });
}

export function settingsPage(c: Ctx, back: () => void, inRace: boolean): Page {
  const { host } = c, put = (p: Partial<Settings>) => host.updateSettings(p);
  const asst = (p: Partial<Assists>) => put({ assists: { ...host.settings.assists, ...p } });
  // the name of a row has to say it all: there is no line underneath that explains it
  const pick = <T>(label: string, values: readonly T[], get: () => T, set: (v: T) => void, show: (v: T) => string) => choice(host, { label, values, get, set, show });
  const S = (label: string, min: number, max: number, step: number, k: 'renderScale' | 'motionBlur' | 'cameraShake' | 'fov' | 'keySteer' | 'mouseSteer' | 'master' | 'engine' | 'sfx' | 'ambience' | 'music', show = pct) => slider(host, { label, min, max, step, get: () => host.settings[k], set: (v) => put({ [k]: v }), show });
  const T = (label: string, k: 'dynamicRes' | 'shadows' | 'postfx' | 'radioVoice') => toggle(host, { label, get: () => host.settings[k], set: (v) => put({ [k]: v }) });
  const A = (label: string, k: 'autoGas' | 'autoBrake' | 'autoDrs' | 'abs') => toggle(host, { label, get: () => host.settings.assists[k], set: (v) => { asst({ [k]: v }); syncAll(); } });
  const AS = (label: string, step: number, k: 'guide' | 'steer' | 'stability') => slider(host, { label, min: 0, max: 1, step, get: () => host.settings.assists[k], set: (v) => { asst({ [k]: v }); syncAll(); }, show: pct });
  const groups: { name: string; keys: (keyof Settings)[]; help?: (keyof Assists)[]; rows: Row[] }[] = [
    { name: '그래픽', keys: ['quality', 'renderScale', 'dynamicRes', 'targetFps', 'shadows', 'postfx', 'motionBlur', 'cameraShake', 'fov'], rows: [
      // the reset button leaves it alone: it is a fact about the machine, not a taste
      pick('기기 사양', ['low', 'medium', 'high'] as DeviceSpec[], () => host.settings.spec ?? 'medium', (v) => { put({ spec: v, quality: 'auto' }); syncAll(); }, (v) => SPEC_NAME[v]),
      pick('화질', ['auto', 'low', 'medium', 'high', 'ultra'] as Settings['quality'][], () => host.settings.quality, (v) => { put({ quality: v }); syncAll(); }, (v) => QUALITY[v]),
      S('해상도', 0.5, 1, 0.05, 'renderScale'), T('자동 해상도', 'dynamicRes'),
      pick('프레임', [30, 60, 120] as const, () => host.settings.targetFps, (v) => put({ targetFps: v }), String),
      T('그림자', 'shadows'), T('광원 효과', 'postfx'), S('모션 블러', 0, 1, 0.05, 'motionBlur'), S('카메라 흔들림', 0, 1, 0.05, 'cameraShake'), S('시야각', 60, 100, 2, 'fov', (v) => `${v}°`),
    ] },
    { name: '어시스트', keys: [c.touchOnly ? 'touchSteer' : 'steerBy', 'racingLine', 'difficulty'], help: ['autoGas', 'autoBrake', 'autoGear', 'autoDrs', 'guide'], rows: [
      modeRow(c, () => syncAll()), steerRow(c, () => syncAll()), A('자동 가속', 'autoGas'), A('자동 브레이크', 'autoBrake'), gearRow(c, () => syncAll()), A('자동 DRS', 'autoDrs'), AS('트랙 유지', 0.1, 'guide'),
      pick('레이싱 라인', ['off', 'corners', 'full'] as const, () => host.settings.racingLine, (v) => put({ racingLine: v }), (v) => ({ off: '끔', corners: '코너', full: '전체' })[v]),
      pick('난이도', [0, 1, 2, 3] as const, () => host.settings.difficulty, (v) => put({ difficulty: v }), difficultyName),
    ] },
    { name: '핸들링', keys: ['keySteer', 'mouseSteer'], help: ['steer', 'stability', 'tc', 'abs'], rows: [
      S('키보드 감도', 0.6, 1.6, 0.1, 'keySteer'), S('마우스 감도', 0.5, 2, 0.1, 'mouseSteer'), AS('조향 보조', 0.1, 'steer'), AS('자세 제어', 0.05, 'stability'),
      pick('트랙션 컨트롤', [0, 1, 2] as const, () => host.settings.assists.tc, (v) => { asst({ tc: v }); syncAll(); }, (v) => ['끔', '약', '강'][v]), A('ABS', 'abs'),
    ] },
    { name: '사운드', keys: ['master', 'engine', 'sfx', 'ambience', 'music', 'radioVoice'], rows: [S('전체', 0, 1, 0.05, 'master'), S('엔진', 0, 1, 0.05, 'engine'), S('효과음', 0, 1, 0.05, 'sfx'), S('환경음', 0, 1, 0.05, 'ambience'), S('음악', 0, 1, 0.05, 'music'), T('무전 음성', 'radioVoice')] },
    { name: 'HUD', keys: ['hud', 'units', 'splitDir'], rows: [
      pick('HUD', ['full', 'minimal', 'off'] as const, () => host.settings.hud, (v) => put({ hud: v }), (v) => ({ full: '전체', minimal: '심플', off: '끔' })[v]),
      pick('순위표', ['short', 'full'] as const, () => c.profile.tower, (v) => { c.profile.tower = v; c.save(); }, (v) => (v === 'full' ? '전체' : '내 주변')),
      pick('속도', ['kmh', 'mph'] as const, () => host.settings.units, (v) => put({ units: v }), (v) => (v === 'kmh' ? 'km/h' : 'mph')),
      pick('2인 화면', ['horizontal', 'vertical'] as const, () => host.settings.splitDir, (v) => put({ splitDir: v }), (v) => (v === 'horizontal' ? '위아래' : '좌우')),
    ] },
  ];
  const syncAll = () => groups.forEach((g) => g.rows.forEach((r) => r.sync()));
  const body = div('set__rows');
  let tab = 0;
  const reset = button('초기화', () => {
    const p: Partial<Settings> = {}; for (const k of groups[tab].keys) (p as Record<string, unknown>)[k] = DEFAULT_SETTINGS[k];
    const g = groups[tab]; if (g.help) p.assists = { ...host.settings.assists, ...Object.fromEntries(g.help.map((k) => [k, DEFAULT_SETTINGS.assists[k]])) } as Assists;
    if (groups[tab].name === 'HUD') { c.profile.tower = 'short'; c.save(); }
    put(p); host.uiSound('toggle'); syncAll();
  }, 'btn--sub');
  const tabs = groups.map((g, i) => {
    const t: Focusable = div('tab f', span('tab__lamp'), g.name); t.tabIndex = 0; t.setAttribute('role', 'tab');
    t.addEventListener('focus', () => show(i)); t.addEventListener('click', () => { show(i); host.uiSound('select'); groups[i].rows[0].el.focus(); });
    t.go = { right: () => groups[tab].rows[0].el };
    return t;
  });
  const show = (i: number) => { tab = i; tabs.forEach((t, k) => { t.classList.toggle('sel', k === i); t.setAttribute('aria-selected', String(k === i)); }); body.replaceChildren(...groups[i].rows.map((r) => r.el), reset); groups[i].rows.forEach((r) => r.sync()); };
  groups.forEach((g) => g.rows.forEach((r) => { r.el.go = { ...(r.el.go ?? {}) }; }));

  // live readout: what the picture costs right now
  const fps = new Txt(span('perf__v')), bars = lamps(5, 'perf__l');
  const perf = div('perf', div('perf__n', fps.el, span('perf__u', 'fps')), bars);
  let raf = 0, n = 0, t0 = performance.now();
  const loop = (t: number) => {
    raf = requestAnimationFrame(loop); n++;
    if (t - t0 > 500) {
      const p = host.perf?.(), f = p ? p.fps : (n * 1000) / (t - t0); n = 0; t0 = t;
      fps.set(String(Math.round(f))); const goal = host.settings.targetFps; setLamps(bars, Math.max(1, Math.min(5, Math.round((f / goal) * 5))));
    }
  };
  raf = requestAnimationFrame(loop);
  const e = page('set' + (inRace ? ' set--race' : ''), '설정', [H_BACK], div('set__tabs', ...tabs, button('조작키 변경', () => c.controls(() => c.settings(back)), 'btn--sub')), body, perf);
  show(0); host.stage('settings');
  return {
    id: 'settings', el: e, pane: [55, 0], depth: 2, first: () => tabs[tab],
    back: () => { if (tabs.includes(document.activeElement as HTMLElement) || !body.contains(document.activeElement)) back(); else tabs[tab].focus(); },
    leave: () => cancelAnimationFrame(raf),
  };
}

// ───────────────────────── controls
type K = [code: string, label: string, w?: number];
const BOARD: K[][] = [
  [['Escape', 'Esc'], ['Digit1', '1'], ['Digit2', '2'], ['Digit3', '3'], ['Digit4', '4'], ['Digit5', '5'], ['Digit6', '6'], ['Digit7', '7'], ['Digit8', '8'], ['Digit9', '9'], ['Digit0', '0'], ['Minus', '-'], ['Equal', '='], ['Backspace', '←', 2]],
  [['Tab', 'Tab', 1.5], ['KeyQ', 'Q'], ['KeyW', 'W'], ['KeyE', 'E'], ['KeyR', 'R'], ['KeyT', 'T'], ['KeyY', 'Y'], ['KeyU', 'U'], ['KeyI', 'I'], ['KeyO', 'O'], ['KeyP', 'P'], ['BracketLeft', '['], ['BracketRight', ']'], ['Backslash', '\\', 1.5]],
  [['CapsLock', 'Caps', 1.75], ['KeyA', 'A'], ['KeyS', 'S'], ['KeyD', 'D'], ['KeyF', 'F'], ['KeyG', 'G'], ['KeyH', 'H'], ['KeyJ', 'J'], ['KeyK', 'K'], ['KeyL', 'L'], ['Semicolon', ';'], ['Quote', "'"], ['Enter', 'Enter', 2.25]],
  [['ShiftLeft', 'Shift', 2.25], ['KeyZ', 'Z'], ['KeyX', 'X'], ['KeyC', 'C'], ['KeyV', 'V'], ['KeyB', 'B'], ['KeyN', 'N'], ['KeyM', 'M'], ['Comma', ','], ['Period', '.'], ['Slash', '/'], ['ShiftRight', 'Shift', 2.75]],
  [['ControlLeft', '', 1.25], ['MetaLeft', '', 1.25], ['AltLeft', '', 1.25], ['Space', 'Space', 6.25], ['AltRight', '', 1.25], ['MetaRight', '', 1.25], ['ContextMenu', '', 1.25], ['ControlRight', '', 1.25]],
];
function usage(l:Layout) {
  const map:Record<string,string> = { Escape:'일시정지' };
  for (const a of actionsFor(l)) for (const k of bindings[l][a]) map[k]=actions[a];
  return map;
}
type View = 'touch' | 'solo' | 'duel' | 'mouse' | 'pad';
/** The keyboard as it lies on the table. A key with a job is picked up with Enter or a click, and the next key pressed gets the job. */
export function controlsPage(c: Ctx, back: () => void, start: View = c.touchOnly ? 'touch' : c.host.settings.steerBy === 'mouse' ? 'mouse' : 'solo'): Page {
  const { host } = c, view = div('ctl__view'), foot = div('ctl__foot'), say = div('ctl__say'); let mode: View = start, held = ''; const keyEls = new Map<string, Focusable>();
  const layoutOfKey = (code: string): Layout => (mode === 'solo' ? 'solo' : usage('p1')[code] && code !== 'Escape' ? 'p1' : 'p2');
  const key = (use: Record<string, string>, p1: Record<string, string> | null) => ([code, label, w = 1]: K) => {
    const job = use[code], k: Focusable = div('key' + (job ? ' use' : '') + (p1 && job && code !== 'Escape' ? (p1[code] ? ' p1' : ' p2') : ''), span('key__l', label), job ? span('key__u', job) : null);
    k.style.setProperty('--w', String(w)); keyEls.set(code, k); k.dataset.code = code;
    if (job && code !== 'Escape') { k.classList.add('f'); k.tabIndex = 0; k.setAttribute('role', 'button'); k.setAttribute('aria-label', `${job} ${label}`); }
    k.addEventListener('click', () => { if (held) drop(code); else if (job && code !== 'Escape') lift(code); }); return k;
  };
  const draw = () => {
    keyEls.clear(); held = ''; view.classList.remove('lifted'); foot.classList.toggle('off', mode === 'touch' || mode === 'pad' || mode === 'mouse'); say.replaceChildren();
    if (mode === 'touch') view.replaceChildren(div('touch-guide', ...[
      ['조향', '조향에서 터치 바, 휠, 기울기를 고르세요. 휠은 테두리를 잡고 돌립니다.'],
      ['기울기', '기기를 똑바로 들고 중앙 맞춤을 누르세요. 센서가 꺼져도 바를 쓸 수 있습니다.'],
      ['가속 · 브레이크', '오른쪽 페달 위쪽을 누르면 세게, 아래쪽을 누르면 약하게 밟습니다.'],
      ['BOOST', '누르는 동안 배터리를 씁니다. 가속에서 위로 밀어도 됩니다.'],
      ['DRS · 변속', 'DRS 구간에서 눌러 뒷날개를 여세요. 수동 기어는 −와 +로 바꿉니다.'],
      ['피트', '타이어를 눌러 종류를 고르세요. PIT를 누르면 요청하고 다시 누르면 취소합니다.'],
      ['시점 · HUD', '오른쪽 위에서 카메라와 화면 정보를 바꾸거나 잠시 멈출 수 있습니다.'],
    ].map(([k, v]) => div('', span('', k), v))));
    else if (mode === 'pad') view.replaceChildren(padDrawing()); else if (mode === 'mouse') view.replaceChildren(mouseDrawing());
    else {
      const p1 = mode === 'duel' ? usage('p1') : null, k = key(p1 ? { ...usage('p2'), ...p1 } : usage('solo'), p1);
      view.replaceChildren(div('kb', ...BOARD.map((r) => div('kb__r', ...r.map(k)))), div('kb kb--arrows', div('kb__r', k(['ArrowUp', '↑'])), div('kb__r', k(['ArrowLeft', '←']), k(['ArrowDown', '↓']), k(['ArrowRight', '→']))));
    }
    tabs.forEach((t) => { const on = t.dataset.m === mode; t.classList.toggle('sel', on); t.setAttribute('aria-selected', String(on)); });
  };
  /** the key is in the hand: the board waits for the place to put it */
  const lift = (code: string) => {
    held = code; host.uiSound('toggle'); const k = keyEls.get(code)!; view.classList.add('lifted'); k.classList.add('lift'); say.replaceChildren(span('ctl__job', k.querySelector('.key__u')!.textContent!), span('ctl__new', '새 키')); pop(say, 1.15, 240);
  };
  const putBack = () => { const k = keyEls.get(held); held = ''; view.classList.remove('lifted'); k?.classList.remove('lift'); say.replaceChildren(); host.uiSound('back'); };
  const drop = (code: string) => {
    if (code === held) { putBack(); return; }
    const from = held, was = keyEls.get(from)!.getBoundingClientRect(), to = keyEls.get(code), l = layoutOfKey(from);
    if (!to || !bindable(code)) { host.uiSound('error'); if (to) nudge(to, 4); return; }
    const there = to.getBoundingClientRect(), swap = to.classList.contains('use'); moveKey(l, from, code); host.uiSound('slam'); draw();
    // the job flies to its new key, and the other one back to where this came from
    const fly = (e: HTMLElement | undefined, a: DOMRect, b: DOMRect) => { if (!e || reducedMotion()) return; e.style.zIndex = '2'; e.animate([{ translate: `${a.left - b.left}px ${a.top - b.top}px`, scale: '1.12' }, { translate: '0 0', scale: '1' }], { duration: 420, easing: SNAP }).onfinish = () => { e.style.zIndex = ''; }; };
    fly(keyEls.get(code), was, there); if (swap) fly(keyEls.get(from), there, was); keyEls.get(code)!.focus({ preventScroll: true });
  };
  const tabs = ([...(c.touchOnly ? [['touch', '터치']] as const : []), ['solo', '키보드'], ['duel', '2인'], ['mouse', '마우스'], ['pad', '게임패드']] as const).map(([m, t]) => {
    const b: Focusable = div('tab f', span('tab__lamp'), t); b.dataset.m = m; b.tabIndex = 0; b.setAttribute('role', 'tab');
    b.addEventListener('focus', () => { if (mode !== m) { mode = m; draw(); } }); b.addEventListener('click', () => { mode = m; draw(); host.uiSound('select'); });
    return b;
  });
  const reset = button('초기화', () => { resetKeys(mode === 'duel' ? 'p1' : 'solo'); host.uiSound('toggle'); draw(); }, 'btn--sub'); foot.append(say, reset); draw();
  const flash = (e: KeyboardEvent, on: boolean) => keyEls.get(e.code)?.classList.toggle('down', on);
  const dn = (e: KeyboardEvent) => flash(e, true), up = (e: KeyboardEvent) => { flash(e, false); if (e.code.startsWith('Shift')) { keyEls.get('ShiftLeft')?.classList.remove('down'); keyEls.get('ShiftRight')?.classList.remove('down'); } };
  window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
  const e = page('ctl', '조작', [[['Enter'], 'A', '키 변경'] as Hint, H_BACK], div('ctl__tabs', ...tabs), view, foot);
  const onKey = (k: KeyboardEvent) => {
    if (held) { if (!k.repeat) { if (k.code === 'Escape') putBack(); else drop(codeOf(k)); } return true; }
    // letters only light up here instead of moving the cursor
    return /^(Key|Digit|Space|Shift|Backspace|Comma|Period|Slash)/.test(k.code);
  };
  host.stage('controls');
  return { id: 'controls', el: e, pane: [104, 0, 0.82], depth: 2, first: () => tabs.find((t) => t.dataset.m === mode), back: () => (held ? putBack() : back()), key: onKey, leave: () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); } };
}
function mouseDrawing(): HTMLElement {
  let s = `<svg viewBox="0 0 800 340" class="pad" aria-label="마우스 배치"><rect class="pad__b" x="322" y="70" width="156" height="236" rx="78"/><path class="pad__p" d="M330 158v-10a70 70 0 0 1 56-68v78zM470 158v-10a70 70 0 0 0-56-68v78z"/><rect class="pad__p" x="390" y="100" width="20" height="40" rx="10"/><path class="pad__p" d="M224 232l22-20v12h44v16h-44v12zM576 232l-22-20v12h-44v16h44v12z"/>`;
  const L: [string, string, number, number, number][] = [['브레이크', '', 356, 118, 84], ['핸들', '', 236, 232, 232]], R: typeof L = [['기어', '', 400, 112, 36], ['가속', '', 444, 122, 122]];
  const lab = (a: typeof L, right: boolean) => { for (const [k, t, x, y, ly] of a) { const lx = right ? 648 : 152; s += `<path class="pad__l" d="M${right ? lx - 6 : lx + 6} ${ly}H${right ? 628 : 172}L${x} ${y}"/><circle class="pad__d" cx="${x}" cy="${y}" r="4"/><text class="pad__k" x="${lx}" y="${ly}" dy=".36em" text-anchor="${right ? 'start' : 'end'}">${right ? '' : k}${t ? `<tspan class="pad__t" dx="${right ? 0 : 8}">${t}</tspan>` : ''}${right ? `<tspan dx="${t ? 8 : 0}">${k}</tspan>` : ''}</text>`; } };
  lab(L, false); lab(R, true);
  return raw(s + '</svg>', 'padwrap');
}
function padDrawing(): HTMLElement {
  // labels sit left and right of the drawing, one line each, joined by leader lines
  const L: [string, string, number, number][] = [['브레이크', 'LT', 262, 62], ['기어 −', 'LB', 262, 100], ['조향', '', 262, 168], ['타이어', '', 322, 232], ['복귀', 'Back', 368, 158]];
  const R: [string, string, number, number][] = [['가속', 'RT', 538, 62], ['DRS, 기어 +', 'RB', 538, 100], ['카메라', 'Y', 548, 136], ['피트', 'X', 520, 164], ['뒤 보기', 'B', 576, 164], ['배터리', 'A', 548, 192], ['일시정지', 'Start', 432, 158]];
  let s = `<svg viewBox="0 0 800 340" class="pad" aria-label="게임패드 버튼 배치"><path class="pad__b" d="M262 96C300 84 350 92 400 92s100-8 138 4c40 10 62 60 74 118 10 48 6 92-22 98-34 8-46-44-82-60-30-12-60-12-108-12s-78 0-108 12c-36 16-48 68-82 60-28-6-32-50-22-98 12-58 34-108 74-122z"/>`;
  s += '<path class="pad__p" d="M234 78c4-20 12-30 28-30s26 6 30 28M508 76c4-22 14-28 30-28s24 10 28 30"/><circle class="pad__p" cx="262" cy="168" r="26"/><circle class="pad__p" cx="470" cy="222" r="26"/><path class="pad__p" d="M314 206h16v-0M314 206v16h-16v18h16v16h18v-16h16v-18h-16v-16z"/>';
  for (const [x, y] of [[548, 136], [520, 164], [576, 164], [548, 192]]) s += `<circle class="pad__p" cx="${x}" cy="${y}" r="13"/>`;
  s += '<rect class="pad__p" x="358" y="151" width="20" height="13" rx="6"/><rect class="pad__p" x="422" y="151" width="20" height="13" rx="6"/>';
  const lab = (a: typeof L, right: boolean) => a.forEach(([k, t, x, y], i) => {
    const ly = 30 + i * (right ? 48 : 64), lx = right ? 648 : 152;
    s += `<path class="pad__l" d="M${right ? lx - 6 : lx + 6} ${ly}H${right ? 628 : 172}L${x} ${y}"/><circle class="pad__d" cx="${x}" cy="${y}" r="4"/><text class="pad__k" x="${lx}" y="${ly}" dy=".36em" text-anchor="${right ? 'start' : 'end'}">${right ? '' : k}${t ? `<tspan class="pad__t" dx="${right ? 0 : 8}">${t}</tspan>` : ''}${right ? `<tspan dx="${t ? 8 : 0}">${k}</tspan>` : ''}</text>`;
  });
  lab(L, false); lab(R, true);
  return raw(s + '</svg>', 'padwrap');
}
