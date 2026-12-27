/** Settings and controls pages. The right side of the settings page stays open so changes show live on the picture. */
import type { Assists, Settings } from '../core/types';
import { DEFAULT_SETTINGS } from '../game/store';
import type { Ctx } from './ctx';
import { Txt, div, el, lamps, raw, setLamps, span } from './dom';
import { ICON } from './icons';
import type { Focusable, Page } from './nav';
import { H_ADJ, H_BACK, H_MOVE, button, cap, choice, page, slider, toggle, type Row } from './parts';
import { DIFFICULTY, difficultyName } from './text';

const pct = (v: number) => `${Math.round(v * 100)}%`;
const QUALITY: Record<Settings['quality'], [string, string]> = {
  auto: ['자동', '처음 실행할 때 이 노트북에 맞는 단계를 골라 준다.'],
  low: ['낮음', '그림자와 후처리를 끈다. 오래된 노트북도 부드럽게.'],
  medium: ['중간', '내장 그래픽 노트북에 맞춘 단계.'],
  high: ['높음', '그림자, 반사, 관중석까지 또렷하게. 외장 그래픽 추천.'],
  ultra: ['최고', '모든 효과를 켠다. 성능이 넉넉한 컴퓨터용.'],
};
const TIER: Record<string, string> = { low: '낮음', medium: '중간', high: '높음', ultra: '최고' };
/** one-press driving help levels */
export const PRESET: { name: string; note: string; a: Assists }[] = [
  { name: '편하게', note: '방향만 잡으면 된다. 가속과 브레이크는 차가 알아서 한다.', a: { steer: 1, abs: true, tc: 2, stability: 0.9, autoGear: true, guide: 1, autoGas: true, autoBrake: true, autoDrs: true } },
  { name: '브레이크만', note: '가속은 차가 알아서 한다. 코너 앞에서 브레이크를 밟는다.', a: { steer: 1, abs: true, tc: 2, stability: 0.75, autoGear: true, guide: 0.6, autoGas: true, autoBrake: false, autoDrs: true } },
  { name: '페달 직접', note: '가속도 직접 밟는다. 도움을 줄인 만큼 한계까지 쓸 수 있다.', a: { steer: 0.8, abs: true, tc: 1, stability: 0.4, autoGear: true, guide: 0, autoGas: false, autoBrake: false, autoDrs: false } },
  { name: '전부 직접', note: '잠기고, 돌고, 변속까지 내 몫. 가장 빠르고 가장 어렵다.', a: { steer: 0.6, abs: false, tc: 0, stability: 0.1, autoGear: false, guide: 0, autoGas: false, autoBrake: false, autoDrs: false } },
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
  return toggle(host, { label: '변속', get: () => host.settings.assists.autoGear, set: (v) => { host.updateSettings({ assists: { ...host.settings.assists, autoGear: v } }); again(); }, on: '자동', off: '수동' });
}

export const STEER: Record<Settings['steerBy'], [string, string]> = {
  keys: ['방향키', '왼쪽, 오른쪽 방향키로 꺾는다. 누르고 있는 만큼 돌아간다.'],
  mouse: ['마우스', '마우스를 움직인 만큼 핸들이 돌아간다. 왼쪽 버튼은 브레이크, 오른쪽은 가속, 휠은 수동 변속.'],
};
export function steerRow(c: Ctx, again: () => void): Row {
  const { host } = c;
  return choice(host, { label: '조향', values: ['keys', 'mouse'] as const, get: () => host.settings.steerBy, set: (v) => { host.updateSettings({ steerBy: v }); again(); }, show: (v) => STEER[v][0], wrap: true });
}

export function settingsPage(c: Ctx, back: () => void, inRace: boolean): Page {
  const { host } = c, S = host.settings, put = (p: Partial<Settings>) => host.updateSettings(p);
  const asst = (p: Partial<Assists>) => put({ assists: { ...host.settings.assists, ...p } });
  const notes = new Map<HTMLElement, string | (() => string)>();
  const R = <T extends Row>(r: T, note: string | (() => string)): T => { notes.set(r.el, note); return r; };
  const groups: { name: string; keys: (keyof Settings)[]; help?: (keyof Assists)[]; rows: Row[] }[] = [
    { name: '화면', keys: ['quality', 'renderScale', 'dynamicRes', 'targetFps', 'shadows', 'postfx', 'motionBlur', 'cameraShake', 'fov'], rows: [
      R(choice(host, { label: '화질', values: ['auto', 'low', 'medium', 'high', 'ultra'] as Settings['quality'][], get: () => host.settings.quality, set: (v) => { put({ quality: v }); syncAll(); }, show: (v) => QUALITY[v][0] }), () => QUALITY[host.settings.quality][1]),
      R(slider(host, { label: '해상도', min: 0.5, max: 1, step: 0.05, get: () => host.settings.renderScale, set: (v) => put({ renderScale: v }), show: pct }), '끊길 때 가장 먼저 낮출 항목. 80%까지는 눈에 잘 띄지 않는다.'),
      R(toggle(host, { label: '해상도 자동 조절', get: () => host.settings.dynamicRes, set: (v) => put({ dynamicRes: v }) }), '화면이 무거워지는 순간에만 해상도를 살짝 낮춰 부드러움을 지킨다.'),
      R(choice(host, { label: '목표 프레임', values: [30, 60, 120] as const, get: () => host.settings.targetFps, set: (v) => put({ targetFps: v }), show: (v) => `${v} fps` }), '60이면 충분하다. 120은 고주사율 화면에서만 차이가 난다.'),
      R(toggle(host, { label: '그림자', get: () => host.settings.shadows, set: (v) => put({ shadows: v }) }), '차가 바닥에 붙어 보이게 한다. 끄면 꽤 가벼워진다.'),
      R(toggle(host, { label: '빛 번짐과 색 보정', get: () => host.settings.postfx, set: (v) => put({ postfx: v }) }), '브레이크등, 노을, 야간 조명이 살아난다.'),
      R(slider(host, { label: '속도 잔상', min: 0, max: 1, step: 0.05, get: () => host.settings.motionBlur, set: (v) => put({ motionBlur: v }), show: pct }), '빠를수록 화면 가장자리가 흐른다. 어지러우면 낮춘다.'),
      R(slider(host, { label: '카메라 흔들림', min: 0, max: 1, step: 0.05, get: () => host.settings.cameraShake, set: (v) => put({ cameraShake: v }), show: pct }), '노면과 충격이 카메라로 전해지는 정도.'),
      R(slider(host, { label: '시야각', min: 60, max: 100, step: 2, get: () => host.settings.fov, set: (v) => put({ fov: v }), show: (v) => `${v}°` }), '넓을수록 빨라 보이고, 좁을수록 앞이 크게 보인다.'),
    ] },
    { name: '조작 보조', keys: ['steerBy', 'racingLine', 'difficulty'], help: ['autoGas', 'autoBrake', 'autoGear', 'autoDrs', 'guide'], rows: [
      R(choice(host, { label: '한 번에 고르기', values: [0, 1, 2, 3, -1], get: () => presetOf(host.settings.assists), set: (v) => { asst(presetAssists(v < 0 ? 1 : v, host.settings.assists)); syncAll(); }, show: (v) => (v < 0 ? '직접 설정' : PRESET[v].name), marks: false, wrap: true }), () => PRESET[presetOf(host.settings.assists)]?.note ?? '아래 항목을 하나씩 맞춘 상태.'),
      R(steerRow(c, () => syncAll()), () => STEER[host.settings.steerBy][1]),
      R(toggle(host, { label: '자동 가속', get: () => host.settings.assists.autoGas, set: (v) => { asst({ autoGas: v }); syncAll(); } }), '가속을 대신 밟아 준다. 익숙해지면 끄는 쪽이 빠르다.'),
      R(toggle(host, { label: '자동 브레이크', get: () => host.settings.assists.autoBrake, set: (v) => { asst({ autoBrake: v }); syncAll(); } }), '코너 앞에서 브레이크를 대신 밟아 준다. 익숙해지면 끄는 쪽이 빠르다.'),
      R(toggle(host, { label: '자동 변속', get: () => host.settings.assists.autoGear, set: (v) => { asst({ autoGear: v }); syncAll(); } }), '끄면 E로 올리고 Q로 내린다. 램프 다섯 개가 다 켜졌을 때 올리면 자동보다 빠르다.'),
      R(toggle(host, { label: '자동 DRS', get: () => host.settings.assists.autoDrs, set: (v) => { asst({ autoDrs: v }); syncAll(); } }), '열 수 있는 구간에서 뒷날개를 알아서 연다. 끄면 Space로 연다.'),
      R(slider(host, { label: '길 지키기', min: 0, max: 1, step: 0.1, get: () => host.settings.assists.guide, set: (v) => { asst({ guide: v }); syncAll(); }, show: pct }), '길 밖으로 나가려 할 때만 핸들을 안쪽으로 살짝 되돌린다.'),
      R(choice(host, { label: '주행선 표시', values: ['off', 'corners', 'full'] as const, get: () => host.settings.racingLine, set: (v) => put({ racingLine: v }), show: (v) => ({ off: '끔', corners: '코너만', full: '전체' })[v] }), '트랙 위에 이상적인 길을 그린다. 붉어지면 브레이크를 밟을 때.'),
      R(choice(host, { label: 'AI 난이도', values: [0, 1, 2, 3] as const, get: () => host.settings.difficulty, set: (v) => put({ difficulty: v }), show: (v) => difficultyName(v) }), () => DIFFICULTY[host.settings.difficulty].note),
    ] },
    { name: '차 반응', keys: ['keySteer', 'mouseSteer'], help: ['steer', 'stability', 'tc', 'abs'], rows: [
      R(slider(host, { label: '방향키 반응', min: 0.6, max: 1.6, step: 0.1, get: () => host.settings.keySteer, set: (v) => put({ keySteer: v }), show: pct }), '낮으면 묵직하고 차분하게, 높으면 바로바로 꺾인다. 키보드에만 쓰인다.'),
      R(slider(host, { label: '마우스 반응', min: 0.5, max: 2, step: 0.1, get: () => host.settings.mouseSteer, set: (v) => put({ mouseSteer: v }), show: pct }), '높으면 마우스를 조금만 움직여도 핸들이 끝까지 돌아간다. 조향이 마우스일 때만 쓰인다.'),
      R(slider(host, { label: '조향 보정', min: 0, max: 1, step: 0.1, get: () => host.settings.assists.steer, set: (v) => { asst({ steer: v }); syncAll(); }, show: pct }), '키보드로 꺾어도 타이어가 버티는 만큼만 바퀴를 돌린다.'),
      R(slider(host, { label: '차체 안정', min: 0, max: 1, step: 0.05, get: () => host.settings.assists.stability, set: (v) => { asst({ stability: v }); syncAll(); }, show: pct }), '높으면 스핀이 잘 안 나고, 낮으면 더 날카롭게 꺾인다.'),
      R(choice(host, { label: '헛바퀴 방지', values: [0, 1, 2] as const, get: () => host.settings.assists.tc, set: (v) => { asst({ tc: v }); syncAll(); }, show: (v) => ['끔', '약하게', '충분히'][v] }), '코너를 나오며 가속할 때 뒤가 도는 것을 막는다.'),
      R(toggle(host, { label: '잠김 방지 브레이크', get: () => host.settings.assists.abs, set: (v) => { asst({ abs: v }); syncAll(); } }), '끄면 세게 밟을 때 앞바퀴가 잠겨 연기를 낸다.'),
    ] },
    { name: '소리', keys: ['master', 'engine', 'sfx', 'ambience', 'music', 'radioVoice'], rows: [
      ...([['전체 음량', 'master', '모든 소리를 한꺼번에 조절한다.'], ['엔진', 'engine', '내 차와 주변 차의 엔진 소리.'], ['효과음', 'sfx', '타이어, 연석, 충돌, 메뉴 소리.'], ['주변 소리', 'ambience', '바람, 빗소리, 관중.'], ['음악', 'music', '메뉴와 결과 화면의 음악.']] as const).map(([k, id, n]) =>
        R(slider(host, { label: k, min: 0, max: 1, step: 0.05, get: () => host.settings[id], set: (v) => put({ [id]: v }), show: pct }), n)),
      R(toggle(host, { label: '무전 음성', get: () => host.settings.radioVoice, set: (v) => put({ radioVoice: v }) }), '레이스 엔지니어의 무전을 브라우저 음성으로 읽어 준다.'),
    ] },
    { name: 'HUD', keys: ['hud', 'units', 'splitDir'], rows: [
      R(choice(host, { label: '표시 정보', values: ['full', 'minimal', 'off'] as const, get: () => host.settings.hud, set: (v) => put({ hud: v }), show: (v) => ({ full: '중계 화면', minimal: '핵심만', off: '없음' })[v] }), () => ({ full: '순위표, 지도, 타이어, 날씨까지 전부.', minimal: '속도와 순위, 꼭 필요한 경고만.', off: '아무것도 띄우지 않는다. 달리는 중 H로 바꿀 수 있다.' })[host.settings.hud]),
      R(choice(host, { label: '순위표', values: ['short', 'full'] as const, get: () => c.profile.tower, set: (v) => { c.profile.tower = v; c.save(); }, show: (v) => (v === 'full' ? '스무 대 전부' : '선두와 내 주변') }), () => (c.profile.tower === 'full' ? '스무 대를 항상 띄운다.' : '선두 셋과 내 앞뒤 세 대. 출발 직후와 순위가 크게 흔들릴 때는 스무 대가 다 나온다.')),
      R(choice(host, { label: '속도 단위', values: ['kmh', 'mph'] as const, get: () => host.settings.units, set: (v) => put({ units: v }), show: (v) => (v === 'kmh' ? 'km/h' : 'mph') }), '속도계에 쓰는 단위.'),
      R(choice(host, { label: '2인 화면 분할', values: ['horizontal', 'vertical'] as const, get: () => host.settings.splitDir, set: (v) => put({ splitDir: v }), show: (v) => (v === 'horizontal' ? '위아래' : '좌우') }), '2인 대결에서 화면을 나누는 방향.'),
    ] },
  ];
  void S;
  const syncAll = () => { groups.forEach((g) => g.rows.forEach((r) => r.sync())); say(); };
  const note = el('p', 'note'), body = div('set__rows');
  const say = () => { const n = notes.get(document.activeElement as HTMLElement); note.textContent = n ? (typeof n === 'string' ? n : n()) : ''; };
  let tab = 0;
  const reset = button('이 탭을 기본값으로', () => {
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
  const show = (i: number) => { tab = i; tabs.forEach((t, k) => { t.classList.toggle('sel', k === i); t.setAttribute('aria-selected', String(k === i)); }); body.replaceChildren(...groups[i].rows.map((r) => r.el), reset); groups[i].rows.forEach((r) => r.sync()); say(); };
  groups.forEach((g) => g.rows.forEach((r) => { r.el.go = { ...(r.el.go ?? {}) }; }));
  body.addEventListener('focusin', say); body.addEventListener('click', () => queueMicrotask(say));

  // live readout: what the picture costs right now
  const fps = new Txt(span('perf__v')), tier = new Txt(span('perf__t')), bars = lamps(5, 'perf__l');
  const perf = div('perf', div('perf__n', fps.el, span('perf__u', 'fps')), bars, tier.el);
  let raf = 0, n = 0, t0 = performance.now();
  const loop = (t: number) => {
    raf = requestAnimationFrame(loop); n++;
    if (t - t0 > 500) {
      const p = host.perf?.(), f = p ? p.fps : (n * 1000) / (t - t0); n = 0; t0 = t;
      fps.set(String(Math.round(f))); const goal = host.settings.targetFps; setLamps(bars, Math.max(1, Math.min(5, Math.round((f / goal) * 5))));
      tier.set(p ? `${TIER[p.tier] ?? p.tier} 화질, 해상도 ${pct(p.scale)}` : QUALITY[host.settings.quality][0] + ' 화질');
    }
  };
  raf = requestAnimationFrame(loop);
  const e = page('set' + (inRace ? ' set--race' : ''), '설정', [H_MOVE, H_ADJ, H_BACK], div('set__tabs', ...tabs), body, note, perf);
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
  [['Escape', 'Esc'], ['Digit1', '1'], ['Digit2', '2'], ['Digit3', '3'], ['Digit4', '4'], ['Digit5', '5'], ['Digit6', '6'], ['Digit7', '7'], ['Digit8', '8'], ['Digit9', '9'], ['Digit0', '0'], ['Minus', '-'], ['Equal', '='], ['Backspace', '← 지우기', 2]],
  [['Tab', 'Tab', 1.5], ['KeyQ', 'Q'], ['KeyW', 'W'], ['KeyE', 'E'], ['KeyR', 'R'], ['KeyT', 'T'], ['KeyY', 'Y'], ['KeyU', 'U'], ['KeyI', 'I'], ['KeyO', 'O'], ['KeyP', 'P'], ['BracketLeft', '['], ['BracketRight', ']'], ['Backslash', '\\', 1.5]],
  [['CapsLock', 'Caps', 1.75], ['KeyA', 'A'], ['KeyS', 'S'], ['KeyD', 'D'], ['KeyF', 'F'], ['KeyG', 'G'], ['KeyH', 'H'], ['KeyJ', 'J'], ['KeyK', 'K'], ['KeyL', 'L'], ['Semicolon', ';'], ['Quote', "'"], ['Enter', 'Enter', 2.25]],
  [['ShiftLeft', 'Shift', 2.25], ['KeyZ', 'Z'], ['KeyX', 'X'], ['KeyC', 'C'], ['KeyV', 'V'], ['KeyB', 'B'], ['KeyN', 'N'], ['KeyM', 'M'], ['Comma', ','], ['Period', '.'], ['Slash', '/'], ['ShiftRight', 'Shift', 2.75]],
  [['ControlLeft', '', 1.25], ['MetaLeft', '', 1.25], ['AltLeft', '', 1.25], ['Space', 'Space', 6.25], ['AltRight', '', 1.25], ['MetaRight', '', 1.25], ['ContextMenu', '', 1.25], ['ControlRight', '', 1.25]],
];
const SOLO_USE: Record<string, string> = { KeyW: '가속', KeyS: '브레이크', KeyA: '왼쪽', KeyD: '오른쪽', ArrowUp: '가속', ArrowDown: '브레이크', ArrowLeft: '왼쪽', ArrowRight: '오른쪽', ShiftLeft: '배터리', ShiftRight: '배터리', KeyF: '배터리', Space: 'DRS', KeyP: '피트 요청', KeyC: '카메라', KeyV: '뒤 보기', KeyR: '트랙 복귀', KeyQ: '기어 −', KeyE: '기어 +', Comma: '기어 −', Period: '기어 +', KeyH: 'HUD', Escape: '일시정지', Digit1: '소프트', Digit2: '미디엄', Digit3: '하드', Digit4: '인터', Digit5: '웨트' };
const P1_USE: Record<string, string> = { KeyW: '가속', KeyS: '브레이크', KeyA: '왼쪽', KeyD: '오른쪽', ShiftLeft: '배터리', KeyF: '배터리', KeyQ: '피트', KeyZ: '타이어', KeyC: '카메라', KeyV: '뒤 보기', KeyR: '복귀' };
const P2_USE: Record<string, string> = { ArrowUp: '가속', ArrowDown: '브레이크', ArrowLeft: '왼쪽', ArrowRight: '오른쪽', ShiftRight: '배터리', Slash: '배터리', Enter: '피트', Period: '타이어', KeyM: '카메라', Comma: '뒤 보기', Backspace: '복귀' };

const HOWTO: Record<'solo' | 'duel' | 'mouse' | 'pad', [string, string][]> = {
  solo: [['출발', '신호등이 모두 꺼진 뒤에 가속을 누른다. 자동 가속이면 알아서 나가고, 맞춰 누르면 더 빠르다. 직접 밟을 때 미리 밟고 있으면 헛바퀴로 손해를 본다.'], ['추월', '앞차 뒤에 붙어 바람을 피하고, 직선에서 배터리(Shift 또는 F)와 DRS를 함께 쓴다.'], ['피트', 'P로 요청하고 숫자 키로 타이어를 고른다. 피트 레인은 차가 알아서 달린다.']],
  duel: [['자리', 'P1은 키보드 왼쪽, P2는 오른쪽을 쓴다. 기어와 DRS는 자동.'], ['패드', '게임패드를 하나 꽂으면 P2가 쓰고, 두 개를 꽂으면 순서대로 나눈다.'], ['멈춤', 'Esc를 누르면 두 사람 모두 멈춘다.']],
  mouse: [['켜기', '설정이나 레이스 준비 화면에서 조향을 마우스로 바꾼다. 혼자 달릴 때만 쓴다.'], ['핸들', '화면 가운데가 직진. 마우스를 옮긴 만큼 돌아가고, 아래 작은 핸들이 지금 각도를 보여 준다.'], ['왼손', '키보드도 그대로 쓴다. Shift 배터리, P 피트, C 카메라, Esc 일시정지.']],
  pad: [['조향', '왼쪽 스틱. 살짝 기울인 만큼만 꺾인다.'], ['페달', '오른쪽 트리거가 가속, 왼쪽 트리거가 브레이크. 반만 당겨도 된다.'], ['연결', '게임패드의 아무 버튼이나 한 번 누르면 인식한다.']],
};

export function controlsPage(c: Ctx, back: () => void, start: 'solo' | 'duel' | 'mouse' | 'pad' = c.host.settings.steerBy === 'mouse' ? 'mouse' : 'solo'): Page {
  const { host } = c, view = div('ctl__view'), how = div('ctl__how');
  let mode: 'solo' | 'duel' | 'mouse' | 'pad' = start; const keyEls = new Map<string, HTMLElement>();
  const key = ([code, label, w = 1]: K) => {
    const use = mode === 'solo' ? SOLO_USE[code] : P1_USE[code] ?? P2_USE[code];
    const k = div('key' + (use ? ' use' : '') + (mode === 'duel' && P1_USE[code] ? ' p1' : mode === 'duel' && P2_USE[code] ? ' p2' : ''), span('key__l', label), use ? span('key__u', use) : null);
    k.style.setProperty('--w', String(w)); keyEls.set(code, k); return k;
  };
  const draw = () => {
    keyEls.clear();
    if (mode === 'pad') view.replaceChildren(padDrawing()); else if (mode === 'mouse') view.replaceChildren(mouseDrawing());
    else view.replaceChildren(div('kb', ...BOARD.map((r) => div('kb__r', ...r.map(key)))), div('kb kb--arrows', div('kb__r', key(['ArrowUp', '↑'])), div('kb__r', key(['ArrowLeft', '←']), key(['ArrowDown', '↓']), key(['ArrowRight', '→']))));
    how.replaceChildren(...HOWTO[mode].map(([k, t]) => div('ctl__tip', el('h2', '', k), el('p', '', t))));
    tabs.forEach((t) => { const on = t.dataset.m === mode; t.classList.toggle('sel', on); t.setAttribute('aria-selected', String(on)); });
  };
  const tabs = ([['solo', '혼자서'], ['duel', '둘이서'], ['mouse', '마우스'], ['pad', '게임패드']] as const).map(([m, t]) => {
    const b: Focusable = div('tab f', span('tab__lamp'), t); b.dataset.m = m; b.tabIndex = 0; b.setAttribute('role', 'tab');
    b.addEventListener('focus', () => { if (mode !== m) { mode = m; draw(); } }); b.addEventListener('click', () => { mode = m; draw(); host.uiSound('select'); });
    return b;
  });
  draw();
  const flash = (e: KeyboardEvent, on: boolean) => keyEls.get(e.code)?.classList.toggle('down', on);
  const dn = (e: KeyboardEvent) => flash(e, true), up = (e: KeyboardEvent) => { flash(e, false); if (e.code.startsWith('Shift')) { keyEls.get('ShiftLeft')?.classList.remove('down'); keyEls.get('ShiftRight')?.classList.remove('down'); } };
  window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
  const e = page('ctl', '조작법', [[['←', '→'], '✛', '보기 바꾸기'], H_BACK], div('ctl__tabs', ...tabs), view, how);
  // letters only light up here instead of moving the cursor
  const swallow = (k: KeyboardEvent) => /^(Key|Digit|Space|Shift|Backspace|Enter|Comma|Period|Slash)/.test(k.code);
  host.stage('controls');
  return { id: 'controls', el: e, pane: [104, 0, 0.82], depth: 2, first: () => tabs.find((t) => t.dataset.m === mode), back, key: swallow, leave: () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); } };
}
function mouseDrawing(): HTMLElement {
  let s = `<svg viewBox="0 0 800 340" class="pad" aria-label="마우스 배치"><rect class="pad__b" x="322" y="70" width="156" height="236" rx="78"/><path class="pad__p" d="M330 158v-10a70 70 0 0 1 56-68v78zM470 158v-10a70 70 0 0 0-56-68v78z"/><rect class="pad__p" x="390" y="100" width="20" height="40" rx="10"/><path class="pad__p" d="M224 232l22-20v12h44v16h-44v12zM576 232l-22-20v12h-44v16h44v12z"/>`;
  const L: [string, string, number, number, number][] = [['왼쪽 버튼', '브레이크', 356, 118, 84], ['좌우로 움직이기', '핸들', 236, 232, 232]], R: typeof L = [['휠', '수동 기어 올리고 내리기', 400, 112, 36], ['오른쪽 버튼', '가속', 444, 122, 122]];
  const lab = (a: typeof L, right: boolean) => { for (const [k, t, x, y, ly] of a) { const lx = right ? 648 : 152; s += `<path class="pad__l" d="M${right ? lx - 6 : lx + 6} ${ly}H${right ? 628 : 172}L${x} ${y}"/><circle class="pad__d" cx="${x}" cy="${y}" r="4"/><text class="pad__k" x="${lx}" y="${ly + 1}" text-anchor="${right ? 'start' : 'end'}">${k}</text><text class="pad__t" x="${lx}" y="${ly + 17}" text-anchor="${right ? 'start' : 'end'}">${t}</text>`; } };
  lab(L, false); lab(R, true);
  return raw(s + '</svg>', 'padwrap');
}
function padDrawing(): HTMLElement {
  // labels sit left and right of the drawing, one line each, joined by leader lines
  const L: [string, string, number, number][] = [['LT', '브레이크', 262, 62], ['LB', '기어 −', 262, 100], ['왼쪽 스틱', '조향', 262, 168], ['방향 패드 ← →', '다음 타이어', 322, 232], ['Back', '트랙 복귀', 368, 158]];
  const R: [string, string, number, number][] = [['RT', '가속', 538, 62], ['RB', 'DRS, 기어 +', 538, 100], ['Y', '카메라', 548, 136], ['X', '피트 요청', 520, 164], ['B', '뒤 보기', 576, 164], ['A', '배터리', 548, 192], ['Start', '일시정지', 432, 158]];
  let s = `<svg viewBox="0 0 800 340" class="pad" aria-label="게임패드 버튼 배치"><path class="pad__b" d="M262 96C300 84 350 92 400 92s100-8 138 4c40 10 62 60 74 118 10 48 6 92-22 98-34 8-46-44-82-60-30-12-60-12-108-12s-78 0-108 12c-36 16-48 68-82 60-28-6-32-50-22-98 12-58 34-108 74-122z"/>`;
  s += '<path class="pad__p" d="M234 78c4-20 12-30 28-30s26 6 30 28M508 76c4-22 14-28 30-28s24 10 28 30"/><circle class="pad__p" cx="262" cy="168" r="26"/><circle class="pad__p" cx="470" cy="222" r="26"/><path class="pad__p" d="M314 206h16v-0M314 206v16h-16v18h16v16h18v-16h16v-18h-16v-16z"/>';
  for (const [x, y] of [[548, 136], [520, 164], [576, 164], [548, 192]]) s += `<circle class="pad__p" cx="${x}" cy="${y}" r="13"/>`;
  s += '<rect class="pad__p" x="358" y="151" width="20" height="13" rx="6"/><rect class="pad__p" x="422" y="151" width="20" height="13" rx="6"/>';
  const lab = (a: typeof L, right: boolean) => a.forEach(([k, t, x, y], i) => {
    const ly = 30 + i * (right ? 48 : 64), lx = right ? 648 : 152;
    s += `<path class="pad__l" d="M${right ? lx - 6 : lx + 6} ${ly}H${right ? 628 : 172}L${x} ${y}"/><circle class="pad__d" cx="${x}" cy="${y}" r="4"/><text class="pad__k" x="${lx}" y="${ly + 1}" text-anchor="${right ? 'start' : 'end'}">${k}</text><text class="pad__t" x="${lx}" y="${ly + 17}" text-anchor="${right ? 'start' : 'end'}">${t}</text>`;
  });
  lab(L, false); lab(R, true);
  return raw(s + '</svg>', 'padwrap');
}
void ICON; void cap;
