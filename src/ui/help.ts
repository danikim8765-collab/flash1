import { keyName } from '../input/bindings';
/** Help: what a thing does and when to use it, as a moving picture, its key and a few words. Everything on one page, open in a race as well. */
import type { Ctx } from './ctx';
import { div, raw, span, type Kid } from './dom';
import { keysOf } from './coach';
import type { Focusable, Page } from './nav';
import { H_BACK, cap, keycaps, page, tyreDot } from './parts';
import { ICON } from './icons';

// ───────────────────────── pictures: one stage of 360 × 132, cars drive to the right
/** the car from above, nose to the right, 46 long */
const top = (cls: string) => `<g class="${cls}"><path class="hc" d="M-23-7h5v4l7-3 12-1 6 4 14 1v4L7 3 1 7l-12-1-7-3v4h-5z"/><path class="hw" d="M-17-10h9v5h-9zM-17 5h9v5h-9zM8-9h8v4H8zM8 5h8v4H8z"/><path class="hn" d="M21-8h3V8h-3z"/></g>`;
/** the tail of the car from the side, large: the flap is the part that moves */
const TAIL = `<g transform="translate(26 14)"><path class="hb" d="M180 92H96L74 70 52 62H34v-8h30l40-18h36l40 12z"/><circle class="ht" cx="58" cy="82" r="26"/><circle class="hr" cx="58" cy="82" r="11"/><path class="hb" d="M6 8h30l6 44H10z"/><path class="hp" d="M2 34c14 4 28 3 40-4v7c-12 6-26 7-40 4z"/><g class="hflap"><path class="hgo" d="M6 26C20 22 30 14 36 2l8 3C38 20 26 30 9 33z"/></g></g>`;
const road = (extra: string) => `<path class="hroad" d="M0 40h360v60H0z"/><path class="hline" d="M0 41.500h360M0 98.500h360"/><path class="hdash" d="M-40 70h440"/>${extra}`;
const svg = (name: string, b: string) => raw(`<svg viewBox="0 0 360 132" class="hart hart--${name}" aria-hidden="true">${b}</svg>`, 'hcard__pic');
const ART = {
  // behind another car by less than a second: the flap lies down, the car goes by, at the brakes it stands up again
  drs: svg('drs', `${TAIL}<g class="hair"><path d="M204 20H84M204 34H96"/></g><g class="hmini"><path class="hroad" d="M206 44h154v44H206z"/><path class="hline" d="M206 45h154M206 87h154"/><path class="hbrake" d="M330 46h30v40h-30z"/><g transform="translate(268 66)">${top('him')}</g><g transform="translate(230 66)">${top('hme hme--drs')}</g></g>`),
  // out of the corner the bar runs out, at the brakes it fills up
  battery: svg('battery', `${road('<path class="hbrake" d="M270 43h90v54h-90z"/>')}<g transform="translate(60 70)"><g class="hme hme--bat"><path class="hfire" d="M-62-3h34v6h-34z"/>${top('')}</g></g><g class="hbat"><path class="hbat__o" d="M112 10h136v20H112zM248 16h5v8h-5z"/><path class="hbat__f" d="M115 13h130v14H115z"/></g>`),
  // in the hole behind the other car it is pulled along, then it goes past
  tow: svg('tow', `${road('')}<g transform="translate(268 70)"><path class="hwake" d="M-26-9-190-20V20L-26 9z"/>${top('him')}</g><g transform="translate(96 70)">${top('hme hme--tow')}</g>`),
  // grip against life; the wet ones carry water away
  tyre: null as unknown as HTMLElement,
  // out of the road, new tyres, back again
  pit: svg('pit', `<path class="hroad" d="M0 14h360v44H0z"/><path class="hline" d="M0 15.500h360M0 56.500h360"/><path class="hlane" d="M8 36C70 36 70 100 128 100h104c58 0 58-64 120-64"/><path class="hbox" d="M150 82h64v36h-64z"/><g class="hme hme--pit">${top('')}</g>`),
  // up through the gears by hand, down by themselves while the brakes are on
  gear: svg('gear', `${road('<path class="hbrake" d="M212 43h148v54H212z"/>')}<g transform="translate(60 70)"><g class="hme hme--gear">${top('')}</g></g><path class="hup" d="M130 27l10-14 10 14z"/><path class="hdn" d="M210 13l10 14 10-14z"/>${[5, 6, 7, 8, 7, 6, 5, 4].map((g, i) => `<text class="hg hg--${i}" x="180" y="32">${g}</text>`).join('')}`),
  // all four wheels over the line, four times
  limits: svg('limits', `<path class="hgrass" d="M0 0h360v132H0z"/><path class="hroad" d="M-10 140C80 60 220 40 370 40v104z"/><path class="hline hline--bend" d="M-10 140C80 60 220 40 370 40"/><g class="hme hme--off">${top('')}</g>`),
};
const tyres = () => div('hcard__pic hty', ...(['S', 'M', 'H'] as const).map((c, i) => div('hty__c', tyreDot(c), span('hty__b hty__b--v', ...[0, 1, 2].map((k) => span(k < 3 - i ? 'on' : ''))), span('hty__b hty__b--l', ...[0, 1, 2].map((k) => span(k < i + 1 ? 'on' : ''))))), div('hty__k', span('', '속도'), span('', '수명')), div('hty__w', raw(ICON.rain), tyreDot('I'), tyreDot('W')));

/** when, and what it brings: two or three words each */
function card(name: string, art: HTMLElement, keys: Kid, when: string[], gain: string): HTMLElement {
  const e: Focusable = div('hcard f', art, div('hcard__h', span('hcard__n', name), keys), div('hcard__w', ...when.map((t) => span('hchip', t)), span('hchip hchip--go', gain)));
  e.tabIndex = 0; e.setAttribute('role', 'group'); e.setAttribute('aria-label', `${name}, ${when.join(', ')}, ${gain}`); return e;
}

export function helpPage(c: Ctx, back: () => void, duel: boolean): Page {
  const { host } = c, grid = div('hlp__g');
  let two = duel; const k1 = keysOf(true, 0), k2 = keysOf(true, 1), solo = keysOf(false, 0);
  const auto = () => span('hauto', '저절로 열리고 닫힘');
  // in a duel both players' keys stand side by side
  const both = (k: 'boost' | 'pit') => span('hduo', span('hduo__p', 'P1'), cap(k1[k][0], k1[k][0].length > 1), span('hduo__p', 'P2'), cap(k2[k][0], k2[k][0].length > 1));
  const draw = () => {
    // who changes gear by hand gets a card more
    const hand = !two && !host.settings.assists.autoGear; grid.classList.toggle('hlp__g--hand', hand);
    const drs = card('DRS', ART.drs, two || host.settings.assists.autoDrs ? auto() : div('hduo', keycaps([[keyName('drs')], 'RB']), span('hauto', '저절로 닫힘')), ['직선', '앞차 1초 안'], '날개 눕고 빨라짐'), battery = card('배터리', ART.battery, two ? both('boost') : keycaps([solo.boost, 'A']), ['직선', '추월'], '브레이크로 충전'), tow = card('슬립스트림', ART.tow, null, ['앞차 바로 뒤'], '끌려가다 추월');
    const tyre = card('타이어', tyres(), null, ['비 오면 I, W'], '닳으면 미끄러움'), pit = card('피트', ART.pit, two ? both('pit') : keycaps([solo.pit, 'X']), ['타이어 닳으면', '비 오면'], '새 타이어'), limits = card('트랙 이탈', ART.limits, null, ['네 바퀴 밖'], '4번이면 +5초');
    // the wide ones above
    grid.replaceChildren(...(hand ? [drs, card('기어', ART.gear, keycaps([[keyName('gearUp')], 'RB'], [[keyName('gearDown')], 'LB']), ['올림은 직접', '내림은 자동'], '먼저 내리면 배터리 더'), tyre, battery, tow, pit, limits] : [drs, battery, tow, tyre, pit, limits]));
    tabs.forEach((t, i) => { const on = !!i === two; t.classList.toggle('sel', on); t.setAttribute('aria-selected', String(on)); });
  };
  const tabs = ['혼자', '2인'].map((t, i) => {
    const b: Focusable = div('tab f', span('tab__lamp'), t); b.tabIndex = 0; b.setAttribute('role', 'tab');
    const take = () => { if (two !== !!i) { two = !!i; draw(); } }; b.addEventListener('focus', take); b.addEventListener('click', () => { take(); host.uiSound('select'); }); return b;
  });
  draw(); host.stage('controls');
  return { id: 'help', el: page('ctl hlp', '도움말', [H_BACK], div('ctl__tabs', ...tabs), grid), pane: [104, 0, 0.9], depth: 2, first: () => tabs[+two], back };
}
