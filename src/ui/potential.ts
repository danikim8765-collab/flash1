import '../styles/potential.css';
import { cost, total, figure, keys, skills, tierColor, type Skill } from '../data/potential';
import { takeRefundNotice, train } from '../game/career';
import type { Ctx } from './ctx';
import { div, el, raw, reducedMotion, span } from './dom';
import { ICON } from './icons';
import { nudge, pop } from './motion';
import type { Focusable, Page } from './nav';
import { page, purse } from './parts';

export function potentialPage(c: Ctx): Page {
  const { host } = c, career = host.career, me = host.season()?.player ?? c.profile.players[0];
  const money = purse(career.points, 'pot-balance', 'points'), price = purse(0, '', 'points'), label = span(), value = div('pot-value'), action = span();
  const control = (name: string, cls: string, run: (e: MouseEvent) => void, ...nodes: HTMLElement[]) => {
    const e: Focusable = el('button', 'f ' + cls, ...nodes);
    e.setAttribute('aria-label', name);
    e.addEventListener('click', run);
    return e;
  };
  let at: Skill = 'start', wide = true, playing = false;
  const view = (upgrade = false) => {
    playing = upgrade && !reducedMotion();
    host.stage('potential', { skill: wide ? null : at, upgrade: playing });
  };
  const skip = () => { if (playing) view(); };
  const select = (key: Skill) => {
    if (at === key && !wide) return;
    wide = false; at = key; refresh(); view();
  };
  const buy = control('업그레이드', 'pot-buy', purchase, action, price);
  const cells = keys.map(k => {
    const name = skills[k][0], bars = div('pot-bars', ...Array.from({ length: 9 }, () => el('i')));
    const e = control(name, 'pot-cell', ev => {
      const accept = ev.detail === 0 && c.nav.device !== 'mouse';
      if (accept && !wide && at === k) purchase();
      else select(k);
    }, span('', name), bars);
    // Moving the pointer from the top row to the buy button must not select a different ability.
    e.addEventListener('focus', () => { if (c.nav.device !== 'mouse' && !opening) select(k); });
    return { k, e, bars };
  });
  let opening = true;
  const overview = control('전체 보기', 'pot-overview', () => { wide = true; refresh(); view(); }, span('', '전체 보기'));
  const back = control('뒤로', 'pot-back', c.main, raw(ICON.left));
  const row = (a: number, b: number) => cells.slice(a, b).map(o => o.e);
  const info = div('pot-info', label, value);
  info.setAttribute('aria-live', 'polite');
  const progress = span('pot-progress');
  const root = page('potential', null, [],
    div('pot-head', back, el('h1', 'scr__title', '잠재력'), overview, progress, money),
    div('pot-deck', div('pot-group', '드라이버'), div('pot-row', ...row(0, 8)),
      div('pot-group', '팀'), div('pot-row', ...row(8, 13), info, buy)));
  function refresh() {
    const n = career.potential[at], full = n === 9, ask = cost(n);
    for (const { k, e, bars } of cells) {
      const level = career.potential[k];
      e.classList.toggle('current', k === at);
      e.setAttribute('aria-pressed', String(k === at && !wide));
      e.setAttribute('aria-label', skills[k][0] + ' ' + level + '단계');
      [...bars.children].forEach((b, i) => (b as HTMLElement).style.background = i < level ? tierColor(i + 1) : '');
    }
    progress.textContent = total(career.potential) + '/117';
    label.textContent = skills[at][1];
    value.replaceChildren(span('', figure(at, n)));
    if (!full) value.append(raw(ICON.right), span('', figure(at, n + 1)));
    if (at === 'mistake') label.textContent = '실수 확률 · 손실 ' + (3*n) + (full ? '%' : '→' + (3*n+3) + '%') + ' 감소';
    action.textContent = full ? '최고 단계' : '업그레이드';
    price.hidden = full;
    price.set(ask);
    buy.classList.toggle('is-full', full);

    buy.setAttribute('aria-label', full ? '최고 단계' : skills[at][0] + ' 업그레이드 ' + ask + ' 포인트');
    root.classList.toggle('is-focused', !wide);
    overview.classList.toggle('on', wide);
  }
  function notice(text: string, kind: 'gold' | 'points') {
    root.querySelector('.pot-notice')?.remove();
    const note = div('pot-notice ' + kind, text);
    note.setAttribute('role', 'status');
    root.append(note); window.setTimeout(() => note.remove(), 4600);
  }
  function purchase() {
    if (!train(career, at)) {
      if (career.potential[at] < 9) {
        host.uiSound('error'); nudge(buy, 1);
        const short = career.points < cost(career.potential[at]);
        action.textContent = short ? '포인트 부족' : '저장 실패';
        if (short) notice('그랑프리·시즌 완주 또는 미션 성공으로 포인트를 모으세요', 'points');
      }
      return;
    }
    const n = career.potential[at], big = n % 3 === 0;
    wide = false; refresh(); money.set(career.points);
    host.uiSound(big ? 'slam' : 'coin', .95 + n * .04);
    pop(cells[keys.indexOf(at)].bars.children[n - 1] as HTMLElement, 2, 320);
    view(true);
  }
  buy.go = { up: () => cells[keys.indexOf(at)].e };
  host.showCar(me.teamId, me.seat);
  refresh(); view();
  const refund = takeRefundNotice(career);
  if (refund) notice('피트 크루와 타이어 비용 ' + refund.toLocaleString('en-US') + ' 골드를 돌려받았어요', 'gold');
  root.addEventListener('pointerdown', skip, true);
  window.addEventListener('keydown', skip, true);
  queueMicrotask(() => { opening = false; });
  return {
    id: 'potential', el: root, depth: 2, first: () => cells[0].e, back: c.main, start: purchase,
    padInput: skip, leave: () => window.removeEventListener('keydown', skip, true),
  };
}
