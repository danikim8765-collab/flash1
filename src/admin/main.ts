/** The owner's page (/admin). Every request carries the password; the worker decides. */
import '../styles/fonts.css';
import '../styles/base.css';
import '../styles/menu.css';
import './admin.css';
import { div, el, span } from '../ui/dom';
import { button, field } from '../ui/parts';
import { MIN_PASSWORD, newSalt, stretch } from '../game/secret';
import type { UIHost } from '../ui/contract';

interface User { id: string; name: string; created: number; seen: number; blocked: boolean; super: boolean; credits: number | null; points: number; parts: number; licenses: number; missions: number; year: number | null; round: number | null; rounds: number | null; records: number; waiting: number }

const root = document.getElementById('adm')!; root.className = 'ui adm';
const host = {} as UIHost, KEY = 'flash-one-admin';
let password = sessionStorage.getItem(KEY) ?? '';
const say = div('adm__say'), body = div('adm__body'); say.setAttribute('role', 'status');
root.append(el('h1', 'scr__title', '관리자'), say, body);

async function call(path: string, send?: object): Promise<any> {
  const res = await fetch('/api/admin/' + path, { method: send ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + password }, body: send ? JSON.stringify(send) : undefined }).catch(() => null);
  if (res?.ok) return res.json();
  const why = !res ? '연결 안 됨' : res.status === 401 ? '비밀번호가 틀립니다' : res.status === 409 ? '이미 있는 닉네임입니다' : res.status === 429 ? '여러 번 틀렸습니다. 10분 뒤에 다시' : res.status === 404 ? '관리자 화면이 꺼져 있습니다' : '서버 오류 ' + res.status;
  if (res?.status === 401) { login(); } say.textContent = why; throw new Error(why);
}

function login() {
  sessionStorage.removeItem(KEY); let typed = '';
  const f = field(host, { label: '비밀번호', max: 200, get: () => typed, set: (v) => (typed = v), placeholder: '' }); f.input.type = 'password';
  const go = () => { password = typed; void list().then(() => sessionStorage.setItem(KEY, password), () => {}); };
  f.input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  body.replaceChildren(div('adm__login', f.el, button('들어가기', go, 'btn--main'))); f.input.focus();
}

const when = (t: number) => new Date(t).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' });
function row(u: User): HTMLElement {
  const act = (what: object, done: string) => call('act', { id: u.id, ...what }).then(async () => { await list(); say.textContent = done; }, () => {});
  const input = (type: string, label: string, value = '') => { const i = el('input', 'adm__in f'); i.type = type; i.value = value; i.setAttribute('aria-label', label); i.placeholder = label; return i; };
  const money = input('number', '금액'), name = input('text', '닉네임', u.name); name.maxLength = 16; money.min = '1';
  const pass = input('text', '새 비밀번호'); pass.maxLength = 64; pass.autocomplete = 'off';
  const setPassword = async () => {
    const p = pass.value.trim(); if (p.length < MIN_PASSWORD) { say.textContent = `비밀번호는 ${MIN_PASSWORD}자 이상`; return; }
    if (!confirm(`${u.name}의 비밀번호를 바꿀까요? 모든 기기에서 다시 로그인해야 합니다.`)) return;
    const salt = newSalt(); await act({ act: 'password', salt, key: await stretch(p, salt) }, `${u.name}의 비밀번호를 바꿨습니다`);
  };
  // one number per gift: a press that is sent again after a lost answer pays once
  let gift = '';
  money.addEventListener('input', () => (gift = ''));
  return div('adm__user' + (u.blocked ? ' adm__user--blocked' : ''),
    div('adm__who', span('adm__name', u.name), span('', `마지막 접속 ${when(u.seen)} · 가입 ${when(u.created)}${u.super ? ' · 슈퍼 계정' : ''}${u.blocked ? ' · 막힘' : ''}`)),
    div('adm__stat', span('', `${(u.credits ?? 0).toLocaleString('en-US')} 골드${u.waiting ? ` (+${u.waiting.toLocaleString('en-US')} 대기)` : ''} · ${(u.points ?? 0).toLocaleString('en-US')} 포인트`), span('', `부품 ${u.parts} · 라이센스 ${u.licenses} · 미션 ${u.missions} · 랩 기록 ${u.records}`), span('', u.year === null ? '시즌 없음' : `${u.year} 시즌 ${(u.round ?? 0) + 1}/${u.rounds} 라운드`)),
    div('adm__acts',
      money, button('골드 지급', () => { const amount = +money.value; if (!Number.isInteger(amount) || amount < 1 || amount > 1_000_000) { say.textContent = '1에서 1,000,000 사이의 정수'; return; } gift ||= crypto.randomUUID(); void act({ act: 'grant', amount, grant: gift }, `${u.name}에게 ${amount.toLocaleString('en-US')} 골드`); }, 'btn--sub'),
      name, button('이름 바꾸기', () => void act({ act: 'rename', name: name.value }, '바꿨습니다'), 'btn--sub'),
      pass, button('비밀번호 바꾸기', () => void setPassword(), 'btn--sub'),
      button(u.super ? '슈퍼 끄기' : '슈퍼 켜기', () => void act({ act: u.super ? 'unsuper' : 'super' }, u.super ? '껐습니다. 게임이 연결되면 전의 돈으로 돌아갑니다' : '켰습니다. 게임이 연결되면 돈이 채워집니다'), 'btn--sub'),
      button(u.blocked ? '막기 풀기' : '계정 막기', () => { if (u.blocked || confirm(`${u.name} 계정을 막을까요?`)) void act({ act: u.blocked ? 'unblock' : 'block' }, u.blocked ? '풀었습니다' : '막았습니다'); }, 'btn--sub')));
}
async function list() {
  const { users } = await call('users') as { users: User[] };
  say.textContent = `${users.length}명`;
  body.replaceChildren(button('새로 고침', () => void list().catch(() => {}), 'btn--sub'), ...users.map(row));
}
// buttons of the game answer to Enter and the space bar here too
root.addEventListener('keydown', (e) => { const t = e.target as HTMLElement; if (t.getAttribute('role') === 'button' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); t.click(); } });
if (password) void list().catch(() => {}); else login();
