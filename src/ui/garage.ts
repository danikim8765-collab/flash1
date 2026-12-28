import { EXIT_POWER_PERCENT } from '../sim/spec';
import { meanStop } from '../data/crew';
import { equip, palette, prices, trimPrice, upgrade, type Trim, type Upgrade } from '../game/career';
import type { Ctx } from './ctx';
import { div, span } from './dom';
import type { Page } from './nav';
import { button, choice, H_BACK, H_OK, page } from './parts';

const parts = { crew: '피트 크루', power: '중속 출력', tyres: '타이어 내구성' };
const trim = { paint: '차체', wheel: '휠 링', helmet: '헬멧' };
export function garagePage(c: Ctx): Page {
  const { host } = c,
    career = host.career,
    bank = div('bank'),
    note = div('garageNote');
  let slot: 0 | 1 = 0,
    look = { ...career.look },
    armed: Upgrade | null = null;
  const equipped = () => (slot ? career.second : career.look);
  const preview = () => {
    const q = c.profile.players[slot];
    host.showCar(q.teamId, q.seat, look);
    bank.textContent = career.credits + ' CR';
  };
  const hint = '미션에서 CR을 벌고 차고에서 사용하세요.';
  const notify = (ok: boolean, msg: string) => {
    note.textContent = ok ? msg : '크레딧 부족 · ' + hint;
    host.uiSound(ok ? 'gain' : 'error');
    preview();
  };
  const stat = (k: Upgrade, n: number) =>
    k === 'crew' ? meanStop(n).toFixed(2) + '초' : k === 'power' ? '+' + n * EXIT_POWER_PERCENT + '%' : n ? '마모 −' + n * 2 + '%' : '기본 마모';
  const improvements = (Object.keys(parts) as Upgrade[]).map((k) => {
    const value = span(''),
      price = span('');
    const sync = () => {
      const n = career.levels[k],
        next = prices[k][n];
      value.textContent = 'LV ' + n + '   ' + stat(k, n);
      price.textContent = next ? next + ' CR' : 'MAX';
    };
    const buy = button(
      parts[k],
      () => {
        const level = career.levels[k],
          next = prices[k][level];
        if (!next) {
          note.textContent = '최고 레벨입니다.';
          return;
        }
        if (career.credits < next) return notify(false, '');
        if (armed !== k) {
          armed = k;
          note.textContent = parts[k] + '  ' + stat(k, level) + ' → ' + stat(k, level + 1) + ' · 다시 눌러 구매';
          return;
        }
        armed = null;
        notify(upgrade(career, k), parts[k] + ' 업그레이드 완료');
        sync();
      },
      'modRow',
      span('modStats', value, price),
    );
    buy.addEventListener('blur', () => {
      if (armed === k) {
        armed = null;
        note.textContent = hint;
      }
    });
    sync();
    return buy;
  });
  const options = (Object.keys(trim) as Trim[]).map((k) => {
    const sync = () => {
      const price = trimPrice(career, k, look[k]);
      action.querySelector('.btn__t')!.textContent = price ? price + ' CR 구매' : equipped()[k] === look[k] ? '장착 중' : '장착';
    };
    const action = button(
      '',
      () => {
        const ok = equip(career, k, look[k], slot);
        notify(ok, trim[k] + ' 장착 완료');
        sync();
      },
      'modBuy',
    );
    const row = choice(host, {
      label: trim[k],
      values: palette.map((q) => q[1]),
      wrap: true,
      get: () => look[k],
      set: (v) => {
        look[k] = v;
        preview();
        sync();
        note.textContent = '미리보기 · 구매하거나 장착한 색만 저장됩니다.';
      },
      show: (v) => {
        const swatch = span('swatch');
        swatch.style.background = v || 'linear-gradient(120deg,#777,#ddd)';
        return span('trimName', swatch, palette.find((p) => p[1] === v)?.[0]);
      },
    });
    const container = div('modChoice', row.el, action);
    container.addEventListener('focusin', () => host.stage(k === 'paint' ? 'garage' : k));
    sync();
    return {
      el: container,
      refresh: () => {
        row.sync();
        sync();
      },
    };
  });
  const driver = choice(host, {
    label: '꾸미기',
    values: [0, 1] as const,
    get: () => slot,
    set: (v) => {
      slot = v;
      look = { ...equipped() };
      options.forEach((o) => o.refresh());
      preview();
      note.textContent = hint;
    },
    show: (v) => (v ? '2인 P2' : '혼자 · P1'),
    marks: false,
    wrap: true,
  });
  note.textContent = hint;
  preview();
  host.stage('garage');
  for (const part of [...improvements, driver.el]) part.addEventListener('focus', () => host.stage('garage'));
  const e = page(
    'setup garage',
    '차고',
    [H_OK, H_BACK],
    bank,
    div(
      'garageBody',
      div('careerTag', '업그레이드   /   시즌 · 미션 전용'),
      ...improvements,
      div('careerTag', '외관   /   모든 모드 · 구매한 색은 두 선수 공유'),
      driver.el,
      ...options.map((o) => o.el),
      note,
    ),
  );
  return { id: 'garage', el: e, pane: [35, 0, 0.94], depth: 2, back: c.main };
}
