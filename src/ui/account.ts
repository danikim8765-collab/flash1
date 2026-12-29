/** 계정: a nickname and a code, so that the records come along to another device (src/game/account.ts). */
import type { Account, Status, Summary } from '../game/account';
import type { Ctx } from './ctx';
import { div, el, span } from './dom';
import type { Page } from './nav';
import { H_BACK, H_OK, button, field, page } from './parts';

const SAYS: Record<Status, string> = {
  off: '', syncing: '맞추는 중', ok: '서버와 맞춤', offline: '연결 안 됨. 기록은 이 기기에 저장되고, 연결되면 보냅니다', code: '코드가 맞지 않습니다',
  blocked: '막힌 계정입니다', slow: '여러 번 틀렸습니다. 10분 뒤에 다시 해 주세요', error: '서버를 쓸 수 없습니다. 게임은 그대로 할 수 있습니다',
};
const about = (s: Summary) => `${s.credits.toLocaleString('en-US')} 크레딧 · ${s.year === null ? '시즌 없음' : `${s.year} 시즌 ${(s.round ?? 0) + 1}라운드`} · 라이센스 ${s.licenses} · 랩 기록 ${s.records}`;

export function accountPage(c: Ctx): Page {
  const account = c.host.account as Account, body = div('acc'), say = div('acc__say');
  say.setAttribute('role', 'status');
  let shown = '', name = '', code = '', busy = false;
  const note = (t: string) => { say.textContent = t; };
  const run = async (f: () => Promise<Status | null>) => {
    if (busy) return; busy = true; note(SAYS.syncing);
    const bad = await f(); busy = false; render(); if (bad) note(SAYS[bad]);
  };
  const enter = (i: HTMLInputElement, f: () => void) => i.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); e.stopPropagation(); f(); } });
  const codeRow = () => {
    const f = field(c.host, { label: '코드', max: 40, get: () => code, set: (v) => (code = v), placeholder: '받은 코드 입력' });
    f.input.classList.add('acc__in'); f.input.autocapitalize = 'characters';
    const go = () => { if (code) void run(() => account.login(code)); };
    enter(f.input, go); return [f.el, button('이어하기', go)];
  };
  const out = () => button('로그아웃', () => { account.logout(); render(); }, 'btn--sub');

  const render = () => {
    const user = account.user, q = account.conflict;
    const mode = q ? 'ask' + JSON.stringify(q) : !user ? 'new' : account.status === 'code' ? 'code' : 'in' + user.name + user.code;
    if (mode !== shown) {
      shown = mode;
      if (q) body.replaceChildren(
        el('p', 'acc__h', q.first ? '기록이 두 곳에 있습니다. 어느 쪽을 쓸까요?' : '다른 기기의 기록과 갈라졌습니다. 어느 쪽을 쓸까요?'),
        button('이 기기 기록', () => void account.choose('device'), 'acc__pick', span('acc__sum', about(q.device))),
        button('서버 기록', () => void account.choose('server'), 'acc__pick', span('acc__sum', about(q.server))),
        el('p', 'acc__sub', '고르지 않은 쪽도 서버에 보관됩니다.'));
      else if (!user) {
        const f = field(c.host, { label: '닉네임', max: 16, get: () => name, set: (v) => (name = v), placeholder: '처음이라면' });
        const make = () => { if (name) void run(() => account.signup(name)); };
        enter(f.input, make);
        body.replaceChildren(f.el, button('계정 만들기', make, 'btn--main'), el('p', 'acc__sub', '이미 코드가 있다면'), ...codeRow());
      } else if (account.status === 'code') body.replaceChildren(el('p', 'acc__h', '코드가 바뀌었습니다. 새 코드를 넣어 주세요.'), ...codeRow(), out());
      else {
        const copy = button('코드 복사', () => void navigator.clipboard?.writeText(user.code).then(() => note('복사했습니다'), () => note('복사하지 못했습니다. 직접 적어 두세요')));
        body.replaceChildren(el('p', 'acc__h', user.name), el('p', 'acc__code', user.code),
          el('p', 'acc__sub', '다른 기기에서 이 코드를 넣으면 이어집니다. 잃어버리면 찾을 수 없으니 적어 두고, 남에게 보이지 마세요.'), copy, out());
      }
      c.nav.focusFirst();
    }
    if (!busy) note(account.user ? SAYS[account.status] : '');
  };

  const back = () => { stop(); if (account.conflict) account.later(); c.main(); };
  const e = page('account', '계정', [H_OK, H_BACK], body, say);
  const stop = account.onChange(render);
  queueMicrotask(render);
  c.host.stage('settings');
  return { id: 'account', el: e, back, leave: stop, depth: 2, pane: [42, 0], first: () => body.querySelector<HTMLElement>('.f') };
}
