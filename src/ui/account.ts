/** 계정: a nickname and a password, so that the records come along to another device (src/game/account.ts). */
import type { Account, Status, Summary } from '../game/account';
import { MIN_PASSWORD } from '../game/secret';
import type { Ctx } from './ctx';
import { div, el, span } from './dom';
import type { Page } from './nav';
import { H_BACK, H_OK, button, field, page } from './parts';

export const SAYS: Record<Status, string> = {
  off: '', syncing: '맞추는 중', ok: '서버와 맞춤', offline: '연결 안 됨. 기록은 이 기기에 저장되고, 연결되면 보냅니다', login: '다시 로그인해 주세요', wrong: '닉네임이나 비밀번호가 맞지 않습니다', taken: '이미 있는 닉네임입니다',
  owner: '이 기기의 기록은 원래 계정에만 저장할 수 있습니다. 그 계정으로 다시 로그인해 주세요.',
  saveFailed: '기록 저장을 확인하지 못했습니다. 기록은 그대로 두었습니다. 다시 시도해 주세요.',
  blocked: '막힌 계정입니다', slow: '여러 번 틀렸습니다. 10분 뒤에 다시 해 주세요', error: '서버를 쓸 수 없습니다. 게임은 그대로 할 수 있습니다',
};
export const about = (s: Summary) => `${s.credits.toLocaleString('en-US')} 골드 · ${s.points.toLocaleString('en-US')} 포인트 · 잠재력 ${s.potential}/117 · ${s.year === null ? '시즌 없음' : `${s.year} 시즌 ${(s.round ?? 0) + 1}라운드`} · 라이센스 ${s.licenses} · 랩 기록 ${s.records}`;

export const choiceNote = (first: boolean) => first
  ? '서버 기록을 선택하면 이 기기 기록은 업로드하지 않습니다.'
  : '두 기록은 합치지 않습니다. 선택한 기록으로 이어서 플레이합니다.';

export function accountPage(c: Ctx): Page {
  const account = c.host.account as Account, body = div('acc'), say = div('acc__say');
  say.setAttribute('role', 'status');
  let changingPassword = false, shown = '', name = '', password = '', busy = false;
  const note = (t: string) => { say.textContent = t; };
  const run = async (f: () => Promise<Status | null>, logout = false) => {
    if (busy) return; busy = true; note(logout ? '마지막 기록을 서버에 저장하고 있습니다…' : SAYS.syncing);
    const bad = await f(); busy = false; if (!bad) password = ''; render(); if (bad) note(logout ? '로그아웃하지 못했습니다. ' + SAYS[bad] : SAYS[bad]);
  };
  const enter = (i: HTMLInputElement, f: () => void) => i.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); e.stopPropagation(); f(); } });
  const login = () => { if (name && password) void run(() => account.login(name, password)); };
  const make = () => {
    if (!name) note('닉네임을 넣어 주세요'); else if (password.length < MIN_PASSWORD) note(`비밀번호는 ${MIN_PASSWORD}자 이상`); else void run(() => account.signup(name, password));
  };
  const rows = () => {
    const n = field(c.host, { label: '닉네임', max: 16, get: () => name, set: (v) => (name = v), placeholder: '' });
    const p = field(c.host, { label: '비밀번호', max: 64, literal:true, get: () => password, set: (v) => (password = v), placeholder: `${MIN_PASSWORD}자 이상` });
    p.input.type = 'password'; n.input.autocapitalize = 'off';
    for (const f of [n, p]) { f.el.classList.add('acc__fld'); enter(f.input, login); }
    return [n.el, p.el];
  };
  const out = () => button('로그아웃', () => void run(() => account.logout(), true), 'btn--sub');

  const choose = (side: 'device' | 'server') => void run(async () => {
    await account.choose(side);
    return account.status === 'ok' ? null : account.status;
  });
  const render = () => {
    const user = account.user, q = account.conflict;
    const mode = changingPassword && !q ? 'password' : q ? 'ask' + JSON.stringify(q) : user ? (account.status === 'login' ? 'again' : 'in' + user.name) : 'new';
    if (mode !== shown) {
      shown = mode;
      if (q) body.replaceChildren(
        el('p', 'acc__h', q.first ? '기록이 두 곳에 있습니다. 어느 쪽을 쓸까요?' : '다른 기기의 기록과 갈라졌습니다. 어느 쪽을 쓸까요?'),
        button('이 기기 기록', () => choose('device'), 'acc__pick', span('acc__sum', about(q.device))),
        button('서버 기록', () => choose('server'), 'acc__pick', span('acc__sum', about(q.server))),
        el('p', 'acc__sub', choiceNote(q.first)));
      else if (changingPassword) {
        const pwd = (label:string) => {
          let value='';
          const f=field(c.host,{label,max:64,get:()=>value,set:v=>value=v,placeholder:'8자 이상',literal:true});
          f.input.type='password'; f.el.classList.add('acc__fld'); return f;
        };
        const old=pwd('현재 비밀번호'), next=pwd('새 비밀번호');
        const change=()=> {
          if (!old.input.value || next.input.value.length < MIN_PASSWORD) { note('현재 비밀번호와 8자 이상의 새 비밀번호를 입력하세요.'); return; }
          void run(async()=>{
            const bad=await account.password(old.input.value,next.input.value);
            if (!bad) changingPassword=false;
            return bad;
          });
        };
        enter(next.input,change);
        body.replaceChildren(old.el,next.el,el('p','acc__sub','다른 기기는 다시 로그인해야 합니다.'),
          button('변경하기',change,'btn--main'),button('취소',()=>{changingPassword=false;render();}));
      }
      else if (!user) body.replaceChildren(...rows(), button('로그인', login, 'btn--main'), button('새 계정 만들기', make),
        el('p', 'acc__sub', '지금 계정을 만들면 이번 플레이 기록이 저장됩니다.'));
      else if (account.status === 'login') {
        name ||= user.name;
        body.replaceChildren(el('p', 'acc__h', '다시 로그인해 주세요.'), ...rows(), button('로그인', login, 'btn--main'), out());
      } else body.replaceChildren(el('p', 'acc__h', user.name),
        el('p', 'acc__sub', '다른 기기에서 이 닉네임과 비밀번호로 로그인하면 이어집니다. 비밀번호를 잊으면 관리자에게 말해 주세요.'), button('비밀번호 변경',()=>{changingPassword=true;render();}), out());
      c.nav.focusFirst();
    }
    if (!busy) note(account.user ? SAYS[account.status] : '');
  };

  const back = () => { if (busy) return; stop(); if (account.conflict) account.later(); c.main(); };
  const e = page('account', '계정', [H_OK, H_BACK], body, say);
  e.append(button('메뉴로 돌아가기',back,'btn--sub acc__return'));
  const stop = account.onChange(render);
  queueMicrotask(render);
  c.host.stage('settings');
  return { id: 'account', el: e, back, leave: stop, depth: 2, pane: [42, 0], first: () => body.querySelector<HTMLElement>('.f') };
}
