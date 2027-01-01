import '../styles/fonts.css';
import '../styles/base.css';
import './admin.css';
import { div, el, lamps, span, type Kid } from '../ui/dom';
import { MIN_PASSWORD, newSalt, stretch } from '../game/secret';
import { PARTS, partById } from '../data/parts';
import { levelsOf, keys, skills, total } from '../data/potential';
import { formatTime } from '../core/math';

interface User {
  id: string;
  name: string;
  created: number;
  seen: number;
  deleted: number | null;
  blocked: boolean;
  super: boolean;
  credits: number | null;
  points: number;
  waiting: number;
  pendingPoints: number;
  records: number;
  licenses: number;
  missions: number;
}
interface Row {
  key: string;
  data: any;
  at: number;
  n: number;
  kept: number;
}
interface Log {
  name: string;
  account: string;
  n: number;
  act: string;
  detail: string;
  at: number;
  scope: string;
}
interface Detail {
  docs: Row[];
  history: Row[];
  snapshots: Log[];
  payouts: { id: string; part: string; amount: number; points: number }[];
}

const actions: Record<string, string> = {
  revoke: '모든 기기 로그아웃',
  delete: '계정 삭제',
  undelete: '계정 복구',
  block: '계정 막기',
  unblock: '차단 해제',
  super: '슈퍼 켜기',
  unsuper: '슈퍼 끄기',
  rename: '이름 변경',
  password: '비밀번호 변경',
  grant: '지급·차감',
  reset: '초기화',
  restore: '이력 복원',
  undo: '작업 전으로 복원',
};
const scopes: Record<string, string> = {
  money: '골드와 포인트',
  parts: '부품과 장착 상태',
  potential: '잠재력',
  season: '시즌과 진행 중인 시즌 경기',
  laps: '모든 랩 기록',
  all: '전체 기록',
};
const labels: Record<string, string> = {
  career: '커리어',
  story: '시즌',
  player: '드라이버',
  ui: '메뉴',
  'race/gp': '그랑프리',
  'race/season': '시즌 경기',
};
const title = (k: string) => scopes[k] ?? labels[k.replace(/^doc:/, '')] ?? k.replace(/^doc:/, '').replace(/^tt\//, '랩 · ');
const num = (v: number) => v.toLocaleString('en-US');
const when = (t: number) => new Date(t).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' });
const gold = (u: User) => Math.max(0, (u.credits ?? 0) + u.waiting);
const nameOf = (id: string) => partById(id)?.name ?? id;
const h = (s: string) => el('h2', '', s);
const p = (s: string) => el('p', '', s);
const line = (...kids: Kid[]) => div('line', ...kids);
const block = (s: string, ...kids: Kid[]) => el('section', 'panel', h(s), ...kids);
const btn = (s: string, run: () => void, cls = '') => {
  const b = el('button', cls, s);
  b.type = 'button';
  b.onclick = run;
  return b;
};
const input = (label: string, type = 'text', max = 16) => {
  const i = el('input');
  i.placeholder = label;
  i.type = type;
  i.maxLength = max;
  i.setAttribute('aria-label', label);
  if (type === 'password') i.autocomplete = 'new-password';
  return i;
};
const select = (label: string, list: Record<string, string>) => {
  const s = el('select');
  s.setAttribute('aria-label', label);
  for (const [value, text] of Object.entries(list)) s.add(new Option(text, value));
  return s;
};
const root = document.getElementById('adm')!;
root.className = 'ui adm';
const brand = div('logo', lamps(5), el('strong', '', 'FLASH ONE'));
const status = div('status'),
  main = el('main'),
  nav = el('nav');
status.setAttribute('role', 'status');
root.append(el('header', '', brand, nav), status, main);
let password = '',
  users: User[] = [],
  active = '',
  tab = '계정',
  sub = '기록',
  busy = false;
const search = input('이름으로 찾기', 'search'),
  sort = select('정렬', { seen: '최근 접속순', gold: '골드 많은 순', name: '이름순' });
const list = div('list'),
  pane = div('paneDetail');

async function request<T>(path: string, body?: object): Promise<T> {
  const res = await fetch('/api/admin/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: 'Bearer ' + password, 'content-type': 'application/json' },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  if (res.ok) return res.json();
  if (res.status === 401 || res.status === 429) login();
  const error = (await res.json().catch(() => ({}))).error;
  const msg: Record<string, string> = {
    'name-taken': '이미 있는 닉네임입니다.',
    'slow-down': '10분 뒤 다시 시도하세요.',
    'wrong-password': '관리자 비밀번호를 확인하세요.',
    changed: '다른 변경이 있었습니다. 새로 고친 뒤 다시 시도하세요.',
    deleted: '삭제 상태가 바뀌었습니다.',
  };
  throw Error(msg[error] ?? (res.status === 404 ? '관리자 기능 또는 기록을 찾을 수 없습니다.' : '입력값과 계정 상태를 확인하세요.'));
}
async function run(task: () => Promise<void>) {
  if (busy) return;
  busy = true;
  main.inert = nav.inert = true;
  status.textContent = '불러오는 중…';
  try {
    await task();
    if (status.textContent === '불러오는 중…') status.textContent = '';
  } catch (e) {
    status.textContent =
      e instanceof Error && !(e instanceof TypeError || e instanceof DOMException)
        ? e.message
        : '연결을 확인한 뒤 작업 이력에서 처리 여부를 확인하세요.';
  } finally {
    busy = false;
    main.inert = nav.inert = false;
  }
}
function login() {
  password = '';
  users = [];
  active = '';
  tab = '계정';
  sub = '기록';
  search.value = '';
  nav.replaceChildren();
  pane.replaceChildren();
  list.replaceChildren();
  status.textContent = '';
  try {
    sessionStorage.removeItem('flash-one-admin');
  } catch {
    /* private browsing */
  }
  const pass = input('관리자 비밀번호', 'password', 200);
  pass.autocomplete = 'current-password';
  const form = el('form', 'panel login', h('관리자 로그인'), pass, el('button', 'primary', '들어가기'));
  form.onsubmit = (e) => {
    e.preventDefault();
    password = pass.value;
    void run(refresh);
  };
  main.replaceChildren(form);
  pass.focus();
}
function tabs(items: string[], selected: string, go: (k: string) => void) {
  return items.map((k) => btn(k, () => go(k), selected === k ? 'selected' : ''));
}
async function refresh() {
  users = (await request<{ users: User[] }>('users')).users;
  nav.replaceChildren(
    ...tabs(['계정', '작업 이력', '휴지통'], tab, (k) => {
      tab = k;
      active = '';
      search.value = '';
      void run(refresh);
    }),
    btn('나가기', login, 'quiet'),
  );
  if (tab === '작업 이력') {
    main.replaceChildren(h(tab));
    return audit();
  }
  const trash = tab === '휴지통',
    count = users.filter((u) => !!u.deleted === trash).length;
  const head = div(
    'heading',
    el('h1', '', trash ? '휴지통' : '드라이버', span('count', count)),
    btn('새로 고침', () => void run(refresh)),
  );
  main.replaceChildren(head);
  if (!trash) main.append(el('details', 'bulk', el('summary', '', '전체 지급'), p('삭제된 계정은 제외합니다.'), grant()));
  main.append(div('layout', div('directory', line(search, sort), list), pane));
  draw();
  if (!active && count && !search.value) active = users.find((u) => !!u.deleted === trash)!.id;
  await show();
}
async function audit(before?: number) {
  const { results } = await request<{ results: Log[] }>('audit', { before });
  for (const r of results)
    main.append(
      div('log', span('', when(r.at)), el('strong', '', r.name), span('', actions[r.act]), span('', r.detail.split(' ').map(title).join(' '))),
    );
  if (!results.length) main.append(p('작업 이력이 없습니다.'));
  if (results.length === 50) main.append(more(() => audit(results.at(-1)!.n)));
}
function more(load: () => Promise<void>) {
  const b = btn(
    '이전 기록 더 보기',
    () =>
      void run(async () => {
        await load();
        b.remove();
      }),
  );
  return b;
}
function draw() {
  const rows = users
    .filter((u) => !!u.deleted === (tab === '휴지통') && u.name.toLowerCase().includes(search.value.toLowerCase()))
    .sort((a, b) => (sort.value === 'gold' ? gold(b) - gold(a) : sort.value === 'name' ? a.name.localeCompare(b.name, 'ko') : b.seen - a.seen));
  list.replaceChildren(
    ...rows.map((u) => {
      const b = btn(
        '',
        () =>
          void run(async () => {
            active = u.id;
            sub = '기록';
            await show();
            if (matchMedia('(max-width:840px)').matches) pane.scrollIntoView();
          }),
        u.id === active ? 'driver current' : 'driver',
      );
      b.append(
        div('', el('strong', '', u.name), u.super && span('badge', '슈퍼'), u.blocked && span('badge warn', '차단'), p(when(u.deleted ?? u.seen))),
        span('gold', num(gold(u)) + ' G'),
      );
      return b;
    }),
  );
  if (!rows.length) list.append(p('표시할 계정이 없습니다.'));
}
search.oninput = () => {
  const selected = users.find((u) => u.id === active);
  if (selected && !selected.name.toLowerCase().includes(search.value.toLowerCase())) {
    active = '';
    pane.replaceChildren();
  }
  draw();
};
sort.onchange = draw;

function act(id: string, data: Record<string, unknown>, message: string) {
  void run(async () => {
    await request('act', { id, ...data });
    await refresh();
    status.textContent = message;
  });
}
function confirmAction(u: User, what: string, detail: string, data: object = {}) {
  const answer = prompt(
    u.name +
      ' · ' +
      detail +
      '\n' +
      (what === 'delete' ? '휴지통에서 복구할 수 있습니다.' : '현재 기록은 복원 지점에 보관됩니다.') +
      '\n계속하려면 닉네임을 그대로 입력하세요.',
  );
  if (answer === u.name) act(u.id, { act: what, confirm: answer, ...data }, u.name + ' · ' + detail + ' 완료');
  else if (answer !== null) status.textContent = '닉네임이 일치하지 않아 취소했습니다.';
}
function grant(u?: User) {
  const kind = select('지급 종류', { gold: '골드', points: '포인트', part: '부품' });
  const amount = input('수량', 'number');
  amount.min = u ? '-1000000' : '1';
  amount.max = '1000000';
  const part = select('부품', Object.fromEntries(PARTS.filter((p) => p.price).map((p) => [p.id, p.name])));
  part.hidden = true;
  let id = '';
  kind.onchange = () => {
    amount.hidden = kind.value === 'part';
    part.hidden = !amount.hidden;
    id = '';
  };
  part.onchange = amount.oninput = () => {
    id = '';
  };
  const go = () => {
    const n = amount.valueAsNumber;
    if (!amount.hidden && (!amount.validity.valid || !Number.isInteger(n) || !n)) {
      status.textContent = u ? '0을 제외한 ±1,000,000 이내의 정수를 입력하세요.' : '1~1,000,000 사이의 정수를 입력하세요.';
      return;
    }
    const label =
      (u?.name ?? '전체 계정') +
      ' · ' +
      (amount.hidden ? nameOf(part.value) + ' 지급' : num(Math.abs(n)) + ' ' + kind.selectedOptions[0].text + (n > 0 ? ' 지급' : ' 차감'));
    if (!confirm(label + '할까요?')) return;
    id ||= crypto.randomUUID();
    act(u?.id ?? '*', { act: 'grant', kind: kind.value, amount: n, part: part.value, grant: id }, label + ' 예약 완료');
  };
  return line(kind, amount, part, btn(u ? '적용' : '모두에게 지급', go, 'primary'));
}
async function show() {
  draw();
  pane.replaceChildren();
  const u = users.find((u) => u.id === active && !!u.deleted === (tab === '휴지통'));
  if (!u) return;
  const name = div('heading', h(u.name), u.super && span('badge', '슈퍼 계정'), u.blocked && span('badge warn', '차단'));
  if (u.deleted) {
    pane.append(
      name,
      p(when(u.deleted) + ' 삭제'),
      btn('계정 복구', () => act(u.id, { act: 'undelete' }, '계정을 복구했습니다.')),
    );
    return;
  }
  const d = await request<Detail>('detail', { id: u.id });
  const content = div('content'),
    bar = div('sub');
  const render = () => {
    bar.replaceChildren(
      ...tabs(['기록', '지급·차감', '복원', '계정 관리'], sub, (k) => {
        sub = k;
        render();
      }),
    );
    content.replaceChildren();
    if (sub === '기록') content.append(records(u, d));
    if (sub === '지급·차감') {
      const had = d.docs.find((r) => r.key === 'career')?.data?.grants ?? [];
      const pending = d.payouts.filter((g) => !had.includes(g.id));
      content.append(
        block('개인 지급·차감', p('차감할 때는 음수를 입력하세요. 잔액은 0 아래로 내려가지 않습니다.'), grant(u)),
        block(
          '동기화 대기',
          p(
            pending.map((g) => (g.part ? nameOf(g.part) : g.points ? num(g.points) + ' 포인트' : num(g.amount) + ' 골드')).join(' · ') ||
              '모두 반영되었습니다.',
          ),
        ),
      );
    }
    if (sub === '계정 관리') content.append(manage(u));
    if (sub === '복원') {
      const points = block('복원 지점', p('선택한 작업 직전으로 해당 항목을 되돌립니다.'));
      for (const r of d.snapshots)
        points.append(
          line(
            p(when(r.at) + ' · ' + title(r.scope) + ' ' + actions[r.act] + ' 전'),
            btn('되돌리기', () => confirmAction(u, 'undo', title(r.scope) + ' 되돌리기', { n: r.n })),
          ),
        );
      const history = block('문서 이력', p('이전 문서와 충돌 시 보관한 기록입니다. 해당 문서만 교체합니다.'));
      const append = (rows: Row[]) => {
        for (const r of rows) {
          const info = el(
            'details',
            '',
            el('summary', '', title(r.key) + ' · ' + when(r.at) + (r.kept ? ' · 보관' : '')),
            el('pre', '', JSON.stringify(r.data, null, 2) ?? '빈 기록'),
          );
          history.append(
            line(
              info,
              btn('복원', () => confirmAction(u, 'restore', title(r.key) + ' 복원', { n: r.n })),
            ),
          );
        }
        if (rows.length === 30)
          history.append(more(async () => append((await request<Detail>('detail', { id: u.id, before: rows.at(-1)!.n })).history)));
      };
      append(d.history);
      content.append(points, history);
    }
  };
  pane.append(name, p('마지막 접속 ' + when(u.seen) + '   ·   가입 ' + when(u.created)), bar, content);
  render();
}
function records(u: User, d: Detail) {
  const data = (key: string) => d.docs.find((r) => r.key === key)?.data;
  const c = data('career'),
    story = data('story'),
    levels = levelsOf(c?.potential);
  const parts: string[] = Array.isArray(c?.parts) ? c.parts : [];
  const stat = (label: string, value: string, cls = '') => div('stat', p(label), el('strong', cls, value));
  const laps = d.docs.filter((r) => r.key.startsWith('tt/'));
  const season = story?.season;
  const skillRows = keys.map((k) => {
    const meter = el('meter');
    meter.max = 9;
    meter.value = levels[k];
    meter.setAttribute('aria-label', skills[k][0]);
    return div('skill', span('', skills[k][0]), meter, el('strong', '', levels[k]));
  });
  return div(
    'records',
    div(
      'stats',
      stat('골드', num(gold(u)), 'gold'),
      stat('포인트', num(Math.max(0, u.points + u.pendingPoints)), 'violet'),
      stat('부품', String(parts.length)),
      stat('잠재력', total(levels) + ' / 117'),
    ),
    u.waiting || u.pendingPoints || u.super ? p('지급 대기분 포함 · 슈퍼 해제 시 사용할 실제 잔액입니다.') : null,
    block(
      '부품',
      parts.length
        ? div('chips', ...parts.map((id) => span(Object.values(c.kit ?? {}).includes(id) ? 'fitted' : '', nameOf(id))))
        : p('보유 부품 없음'),
      parts.length ? p('초록색은 장착 중인 부품입니다.') : null,
    ),
    block('잠재력', div('skills', ...skillRows)),
    block(
      '시즌',
      p(
        story
          ? story.year + ' 시즌 · ' + (season?.done ? '완료' : (season?.round ?? 0) + 1 + ' / ' + (season?.rounds?.length ?? '–') + ' 라운드')
          : '진행 중인 시즌 없음',
      ),
      story && el('details', '', el('summary', '', '시즌 상세'), el('pre', '', JSON.stringify(story, null, 2))),
    ),
    block(
      '랩 기록',
      ...laps.map((r) => line(p(title(r.key)), el('strong', '', formatTime(r.data.best)), span('', r.data.team ?? ''))),
      !laps.length && p('기록 없음'),
    ),
    p('라이센스 ' + u.licenses + ' · 미션 ' + u.missions),
  );
}
function manage(u: User) {
  const name = input('새 닉네임'),
    pass = input('새 비밀번호', 'password', 64),
    scope = select('초기화 범위', scopes);
  const simple = (k: string) =>
    btn(actions[k], () => {
      if (confirm(u.name + ' · ' + actions[k] + ' 진행할까요?')) act(u.id, { act: k }, actions[k] + ' 완료');
    });
  return div(
    'records',
    block(
      '로그인 정보',
      line(
        name,
        btn('이름 변경', () => {
          if (name.value.trim()) act(u.id, { act: 'rename', name: name.value }, '이름을 변경했습니다.');
        }),
      ),
      line(
        pass,
        btn('비밀번호 변경', () => {
          if (pass.value.length < MIN_PASSWORD) {
            status.textContent = '비밀번호는 8자 이상입니다.';
            return;
          }
          if (!confirm(u.name + '의 비밀번호를 변경하고 모든 기기에서 로그아웃할까요?')) return;
          const secret = pass.value;
          pass.value = '';
          void run(async () => {
            const salt = newSalt();
            await request('act', { act: 'password', id: u.id, salt, key: await stretch(secret, salt) });
            status.textContent = '비밀번호를 변경했습니다.';
          });
        }),
      ),
    ),
    block('이용 설정', line(simple(u.super ? 'unsuper' : 'super'), simple(u.blocked ? 'unblock' : 'block'), simple('revoke'))),
    block(
      '기록 초기화',
      line(
        scope,
        btn('초기화', () => confirmAction(u, 'reset', scopes[scope.value] + ' 초기화', { scope: scope.value }), 'danger'),
      ),
    ),
    block(
      '계정 삭제',
      p('모든 기기에서 로그아웃하고 휴지통으로 옮깁니다.'),
      btn('계정 삭제', () => confirmAction(u, 'delete', '계정 삭제'), 'danger'),
    ),
  );
}
login();
