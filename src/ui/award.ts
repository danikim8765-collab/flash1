import type { Medal } from '../game/store';
import type { Ctx } from './ctx';
import { div, el, raw, reducedMotion, span } from './dom';
import type { Page } from './nav';
import { MEDAL_NAME } from './text';

// A coin in CSS 3D. The milled edge is a cylinder of tangent facets between two stamped faces.
function medal(rank: number) {
  const sprig = Array.from(
    { length: 9 },
    (_, i) => '<path transform="rotate(' + i * 10 + ' 100 100)" d="M33 101Q21 91 27 81Q34 88 33 101Q36 90 45 87Q44 98 33 101"/>',
  ).join('');
  const face = () =>
    div(
      'stamp',
      raw(
        '<svg viewBox="0 0 200 200"><g transform="rotate(-58 100 100)">' +
          sprig +
          '</g><g transform="translate(200 0) scale(-1 1) rotate(-58 100 100)">' +
          sprig +
          '</g><path d="M87 152h32l-5 6H82zM96 46l4-9 4 9 10 1-8 7 2 10-8-5-8 5 2-10-8-7z"/></svg>',
      ),
      span('stampNo', rank),
      span('stampName', 'FLASH ONE'),
    );
  const rim = Array.from({ length: 60 }, (_, i) => {
    const side = el('i');
    side.style.transform = 'rotateZ(' + i * 6 + 'deg) translateY(-8.98rem) rotateX(90deg)';
    side.style.filter = 'brightness(' + (0.75 + 0.4 * Math.cos(i * 0.21)) + ')';
    return side;
  });
  return div('coin', face(), ...rim, face());
}

export function award(c: Ctx, m: NonNullable<Medal>, title: string, earned: number, done: () => void): Page {
  const rank = { gold: 1, silver: 2, bronze: 3 }[m],
    calm = reducedMotion(),
    amount = span(''),
    total = c.host.career.credits;
  const sparks = div('sparks'),
    timers: number[] = [];
  const e = div(
    'scr award ' + m,
    div('awardTitle', title),
    div('prize', sparks, medal(rank)),
    div('awardMetal', MEDAL_NAME[m]),
    div('awardPay', earned ? '+' + earned + ' CR' : '이미 취득한 라이센스', span('awardTotal', '보유  ', amount, ' CR')),
    div('awardSkip', '눌러서 계속'),
  );
  const delay = (f: () => void, ms: number) => timers.push(window.setTimeout(f, ms));
  let closed = false;
  function leave() {
    closed = true;
    timers.forEach(clearTimeout);
  }
  function next() {
    if (closed) return;
    leave();
    done();
  }
  e.addEventListener('click', next);
  const hit = calm ? 0 : 380;
  if (!calm) {
    c.host.uiSound('sweep');
    for (let i = 0; i < [0, 72, 36, 18][rank]; i++) {
      const spark = el('i'),
        rot = 'rotate(' + i * 137.5 + 'deg)';
      sparks.append(spark);
      spark.animate(
        [
          { transform: rot + ' translateY(-8rem)', opacity: 1 },
          { transform: rot + ' translateY(-' + (13 + (i % 13)) + 'rem)', opacity: 0 },
        ],
        { delay: hit + (i % 7) * 14, duration: 380 + (i % 5) * 86, easing: 'ease-out', fill: 'both' },
      );
    }
  }
  delay(() => c.host.uiSound('slam'), hit);
  if (rank < 3) delay(() => c.host.uiSound('gain'), hit + 100);
  if (rank === 1) delay(() => c.host.uiSound('start'), hit + 260);
  amount.textContent = String(total - earned);
  const ticks = calm || !earned ? 1 : 8;
  for (let i = 1; i <= ticks; i++)
    delay(
      () => {
        amount.textContent = String(total - earned + Math.round((earned * i) / ticks));
        if (earned && i % 2 === 0) c.host.uiSound('count');
      },
      hit + 180 + i * 63,
    );
  delay(next, rank === 1 ? 2050 : 1750);
  return {
    id: 'award',
    el: e,
    back: next,
    start: next,
    key: (k) => {
      if (!k.repeat) next();
      return true;
    },
    leave,
  };
}
