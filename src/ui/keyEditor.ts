import { actions, actionsFor, bindings, label, layouts, rebind, resetKeys, type Binding, type Layout } from '../input/bindings';
import { codeOf } from '../input/input';
import type { Ctx } from './ctx';
import { div, span } from './dom';
import type { Page } from './nav';
import { H_BACK, button, cap, page } from './parts';

export function keyEditor(c: Ctx, back: () => void): Page {
  let layout: Layout = 'solo',
    pending: Binding | null = null;
  const grid = div('bindGrid'),
    message = div('bindMessage');
  message.setAttribute('aria-live', 'polite');
  const hint = '동작 선택 후 새 키를 누르세요. 기존 보조 키도 함께 교체됩니다. Esc 취소';
  const tabs = (Object.keys(layouts) as Layout[]).map((l) =>
    button(layouts[l], () => {
      layout = l;
      draw();
    }),
  );
  const draw = (note = hint) => {
    pending = null;
    message.textContent = note;
    tabs.forEach((t, i) => t.classList.toggle('chosen', Object.keys(layouts)[i] === layout));
    grid.replaceChildren(
      ...actionsFor(layout).map((a) => {
        const b = button(
          actions[a],
          () => {
            pending = a;
            message.textContent = actions[a] + '에 쓸 키를 누르세요 · Esc 취소';
            grid.querySelector('.waiting')?.classList.remove('waiting');
            b.classList.add('waiting');
          },
          'bindKey',
          span('bindCaps', ...bindings[layout][a].map((k) => cap(k === 'ShiftLeft' ? 'LShift' : label(k)))),
        );
        return b;
      }),
    );
    reset.querySelector('.btn__t')!.textContent = (layout === 'solo' ? '혼자' : '2인 전체') + ' 초기화';
  };
  const reset = button(
    '',
    () => {
      resetKeys(layout);
      draw('기본 키로 돌아왔습니다');
      c.host.uiSound('toggle');
    },
    'btn--sub',
  );
  draw();
  return {
    id: 'bindings',
    depth: 3,
    pane: [110, 0, 0.94],
    back,
    el: page('bindings', '조작키 변경', [H_BACK], div('bindBody', div('bindTabs', ...tabs, reset), message, grid)),
    key: (e) => {
      if (!pending) return false;
      if (e.repeat) return true;
      const index = actionsFor(layout).indexOf(pending);
      const error = e.code === 'Escape' ? '' : rebind(layout, pending, codeOf(e));
      if (error) {
        message.textContent = error + ' · 다시 입력 또는 Esc 취소';
        c.host.uiSound('error');
      } else {
        draw();
        (grid.children[index] as HTMLElement).focus();
        c.host.uiSound('toggle');
      }
      return true;
    },
  };
}
