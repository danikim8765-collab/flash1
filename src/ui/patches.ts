import { PATCHES } from '../data/patches';
import { driverId } from '../game/docs';
import type { Ctx } from './ctx';
import { div, el, raw, span } from './dom';
import { ICON } from './icons';
import type { Focusable, Page } from './nav';
import { H_BACK, button, page } from './parts';
import { markPatchRead } from './patchRead';
import '../styles/patches.css';

export function patchesPage(c: Ctx): Page {
  let index = 0;
  const date = el('time'), latest = span('patches__latest', '최신'), count = span('patches__count');
  const header = el('header', 'patches__header', el('h1', '', '패치노트'), latest, date);
  const title = el('h2', 'patches__title'), items = el('ul', 'patches__items');
  const body = div('patches__body', title, items);
  body.setAttribute('aria-live', 'polite');
  const show = () => {
    const patch = PATCHES[index];
    date.dateTime = patch.date;
    date.textContent = patch.date.replaceAll('-', '.');
    latest.hidden = index !== 0;
    count.textContent = (index + 1) + ' / ' + PATCHES.length;
    title.textContent = patch.title;
    items.replaceChildren(...patch.changes.map(text => el('li', '', text)));
    body.scrollTop = 0;
    for (const [b, off] of [[newer, index === 0], [older, index === PATCHES.length - 1]] as const) {
      if (off) {
        b.setAttribute('aria-disabled', 'true');
        if (document.activeElement === b) close.focus();
      } else b.removeAttribute('aria-disabled');
    }
  };
  const turn = (dir: number) => {
    if (!PATCHES[index + dir]) return true;
    index += dir;
    c.host.uiSound('toggle');
    show();
    return true;
  };
  const close: Focusable = button('확인', () => { c.host.uiSound('select'); c.main(); });
  const newer: Focusable = button('최근 글', () => turn(-1), 'patches__newer', raw(ICON.left));
  const older: Focusable = button('이전 글', () => turn(1), '', raw(ICON.right));
  for (const b of [newer, close, older]) {
    b.adjust = turn;
    const scroll = (dir: number) => { body.scrollTop += dir * body.clientHeight * .75; return b; };
    b.go = { up: () => scroll(-1), down: () => scroll(1) };
  }
  const bar = el('footer', 'patches__actions', newer, count, older, close);
  const panel = el('article', 'patches__panel', header, body, bar);
  panel.dataset.in = 'u';
  const root = page('patches', null, [[['←', '→'], '←→', '날짜 변경'], H_BACK], panel);
  const driver = driverId();
  close.addEventListener('focus', () => markPatchRead(driver, PATCHES[0]), { once: true });
  show();
  c.host.stage('settings');
  return { id: 'patches', el: root, depth: 2, first: () => close, back: c.main };
}
