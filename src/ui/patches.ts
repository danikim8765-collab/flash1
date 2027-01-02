import { PATCHES } from '../data/patches';
import { driverId } from '../game/docs';
import type { Ctx } from './ctx';
import { div, el, raw } from './dom';
import { ICON } from './icons';
import type { Focusable, Page } from './nav';
import { H_BACK, button, page } from './parts';
import { markPatchRead } from './patchRead';
import { still } from './scenes';
import '../styles/patches.css';

function iconButton(name: string, icon: string, action: () => void, cls = ''): Focusable {
  const b = button(name, action, cls, raw(icon));
  b.setAttribute('aria-label', name);
  b.title = name;
  return b;
}

export function patchesPage(c: Ctx): Page {
  let index = 0;
  const date = el('time');
  const body = div('patches__body');
  body.setAttribute('aria-live', 'polite');
  const show = () => {
    const patch = PATCHES[index];
    date.dateTime = patch.date;
    date.textContent = patch.date.slice(2).replaceAll('-', '.');
    const image = el('img', 'patches__image');
    image.alt = '';
    image.src = still(patch.image);
    body.replaceChildren(
      div('patches__lead', el('h2', 'patches__title', patch.title), el('p', '', patch.intro)),
      image,
      ...patch.sections.map(({ heading, text }) => el('section', '', el('h3', '', heading), el('p', '', text))),
      el('section', 'patches__summary', el('h3', '', '핵심 요약'),
        el('ul', '', ...patch.summary.map(line => el('li', '', line)))),
    );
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
  const newer = iconButton('다음 글', ICON.left, () => turn(-1));
  const older = iconButton('이전 글', ICON.right, () => turn(1));
  const close = iconButton('패치노트 닫기', ICON.close, () => { c.host.uiSound('back'); c.main(); }, 'patches__close');
  for (const b of [newer, older, close]) {
    b.adjust = turn;
    const scroll = (dir: number) => { body.scrollTop += dir * body.clientHeight * .75; return b; };
    b.go = { up: () => scroll(-1), down: () => scroll(1) };
  }
  const header = el('header', 'patches__header', el('h1', '', '패치노트'), date, newer, older, close);
  const panel = el('article', 'patches__panel', header, body);
  panel.dataset.in = 'u';
  const root = page('patches', null, [[['←', '→'], '←→', '날짜 변경'], [['↑', '↓'], '↑↓', '스크롤'], H_BACK], panel);
  const driver = driverId();
  close.addEventListener('focus', () => markPatchRead(driver, PATCHES[0]), { once: true });
  show();
  c.host.stage('settings');
  return {
    id: 'patches', el: root, depth: 2, first: () => close, back: c.main,
    key(e) {
      if (e.code !== 'Home' && e.code !== 'End') return false;
      body.scrollTop = e.code === 'Home' ? 0 : body.scrollHeight;
      return true;
    },
  };
}
