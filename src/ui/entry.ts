import { Account } from '../game/account';
import { beginGuest, canExchange, load, pack } from '../game/docs';
import { MIN_PASSWORD } from '../game/secret';
import { div, el, lamps } from './dom';
import { about, SAYS } from './account';
import '../styles/entry.css';

// No Game or menu listeners until the driver has been chosen. In particular,
// constructing Game would already migrate/create and cache a career.
export async function enter(): Promise<void> {
  const account = new Account({ idle: () => true, reload() {}, money() {} });
  if (account.user && canExchange()) {
    await account.sync();
    if (
      !['login', 'blocked'].includes(account.status) &&
      load<{ ready: boolean }>('account')?.ready &&
      !load<{ locked: boolean }>('account')?.locked &&
      !load('parked/' + load<{ id: string }>('account')?.id)
    )
      return;
  }
  const legacy = !account.user && canExchange() && pack().some((d) => d.data !== null);
  const root = div('ui entry'),
    panel = div('entry__panel'),
    body = div('entry__body');
  const note = div('entry__note');
  note.setAttribute('role', 'status');
  const logo = div('entry__brand', lamps(5), el('strong', '', 'FLASH ONE'));
  panel.append(logo, body, note);
  root.append(panel);
  document.body.append(root);
  document.getElementById('boot')?.remove();
  const input = (label: string, type: string, autocomplete: string) => {
    const i = el('input');
    i.type = type;
    i.maxLength = type === 'text' ? 16 : 64;
    i.setAttribute('autocomplete', autocomplete);
    i.autocapitalize = 'off';
    i.required = true;
    i.placeholder = type === 'text' ? '닉네임 입력' : '비밀번호 입력';
    return { i, row: el('label', '', label, i) };
  };
  const name = input('닉네임', 'text', 'username'),
    pass = input('비밀번호', 'password', 'current-password');
  name.i.value = account.user?.name ?? '';
  const button = (text: string, run: () => void, cls = '') => {
    const b = el('button', cls, text);
    b.type = 'button';
    b.onclick = run;
    return b;
  };
  return new Promise((resolve) => {
    const start = () => {
      root.remove();
      resolve();
    };
    let signup = false;
    const go = async (side?: 'device' | 'server') => {
      if (body.inert) return;
      body.inert = true;
      note.textContent = '기록을 확인하고 있습니다…';
      const bad = side
        ? await account.choose(side).then(() => (account.status === 'ok' ? null : account.status))
        : await (signup ? account.signup(name.i.value.trim(), pass.i.value) : account.login(name.i.value.trim(), pass.i.value));
      body.inert = false;
      note.textContent = bad ? SAYS[bad] : '';
      const q = account.conflict;
      if (q) {
        const pick = (side: 'server' | 'device', title: string) => {
          const b = button(title, () => void go(side), 'entry__pick');
          b.append(el('small', '', about(q[side])));
          return b;
        };
        body.replaceChildren(
          el('h1', '', '어느 기록을 쓸까요?'),
          el('p', '', '두 기록은 합치지 않습니다. 고르지 않은 기록은 서버 이력에 보관합니다.'),
          pick('server', '계정에 저장된 기록'),
          pick('device', '이 기기 기록으로 교체'),
          button('돌아가기', () => {
            account.later();
            show();
          }),
        );
      } else if (!bad && load<{ ready: boolean }>('account')?.ready) start();
      else if (account.user) show();
    };
    const show = () => {
      const owner = account.user;
      if (owner) signup = false;
      pass.i.minLength = signup ? MIN_PASSWORD : 1;
      pass.i.placeholder = signup ? '8자 이상' : '비밀번호 입력';
      pass.i.autocomplete = signup ? 'new-password' : 'current-password';
      const form = el('form'),
        submit = el('button', 'primary', signup ? '계정 만들기' : '로그인');
      form.onsubmit = (e) => {
        e.preventDefault();
        void go();
      };
      form.append(name.row, pass.row, submit);
      body.replaceChildren(el('h1', '', signup ? '새 계정 만들기' : owner ? '다시 로그인' : '드라이버 로그인'));
      if (owner) body.append(el('p', '', owner.name + ' 계정으로 로그인하면 기기에 남은 기록을 이어서 저장합니다.'));
      else if (legacy)
        body.append(el('p', '', '예전 기록이 있습니다. 새 계정을 만들면 한 번만 옮기고, 로그인하면 사용할 기록을 고를 수 있습니다.'));
      else body.append(el('p', '', signup ? '다른 곳에서 쓰지 않는 비밀번호를 사용하세요.' : '로그인하면 다른 기기에서도 이어서 달릴 수 있어요.'));
      body.append(form);
      if (!owner)
        body.append(
          button(signup ? '로그인으로 돌아가기' : '새 계정 만들기', () => {
            signup = !signup;
            note.textContent = '';
            show();
          }),
          div(
            'entry__guest',
            el('p', '', '계정 없이는 저장되지 않습니다. 새로고침하거나 게임을 끄면 처음부터 시작합니다.'),
            button('계정 없이 하기', () => {
              beginGuest();
              start();
            }),
          ),
        );
      if (owner && load<{ locked: boolean }>('account')?.locked)
        body.append(
          button('다른 계정 사용', async () => {
            body.inert = true;
            if (await account.park()) location.reload();
            else {
              body.inert = false;
              note.textContent = SAYS.saveFailed;
            }
          }),
          el('p', '', '보내지 못한 기록은 이 기기에 따로 보관하고 같은 계정으로 다시 로그인할 때만 불러옵니다.'),
        );
      if (!canExchange()) {
        form.inert = true;
        note.replaceChildren(
          '기기 저장소를 열 수 없습니다. ',
          button('다시 시도', () => location.reload()),
        );
      }
    };
    show();
    if (account.status === 'blocked') note.textContent = SAYS.blocked;
  });
}
