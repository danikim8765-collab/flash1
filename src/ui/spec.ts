/**
 * "What kind of machine is this?" Asked once on every device, before the game is built: the browser does not say (Safari calls an old
 * tablet and a new desktop the same), and a race that begins too heavy stutters for a minute until it has found that out by itself.
 * The answer is where quality "auto" begins (render/engine/quality.ts). It stays on the device like the other settings, and can be
 * changed there. Whoever has picked a quality by hand may keep it.
 */
import type { DeviceSpec, Settings } from '../core/types';
import { load, save } from '../game/docs';
import { setAutoCap, urlTier } from '../render/engine/quality';
import { div, el, lamps } from './dom';
import '../styles/fonts.css';
import '../styles/base.css';
import '../styles/entry.css';

export const SPEC_NAME: Record<DeviceSpec, string> = { low: '저사양', medium: '보통', high: '고사양' };
const LIKE: Record<DeviceSpec, string> = { high: '게이밍 노트북, 데스크톱, 최신 아이패드 프로', medium: '일반 노트북, 태블릿', low: '오래된 기기, 발열이나 팬 소리가 클 때' };
const QUALITY: Record<Settings['quality'], string> = { auto: '자동', low: '낮음', medium: '중간', high: '높음', ultra: '최고' };
type Kept = Partial<Settings> | null;

/** what an answer changes in the settings; null = leave the quality as it is */
export function answer(kept: Kept, spec: DeviceSpec | null): Partial<Settings> {
  const q = kept?.quality ?? 'auto'; return spec ? { spec, quality: 'auto' } : { spec: q === 'auto' ? 'medium' : q === 'ultra' ? 'high' : q };
}
/** `best`: what the browser lets one guess. Gives back what has changed, or null if nobody had to be asked */
export function askSpec(best: DeviceSpec): Promise<Partial<Settings> | null> {
  const kept = load<Kept>('settings'), own = kept?.quality ?? 'auto';
  if (kept?.spec || urlTier()) return Promise.resolve(null);
  return new Promise((resolve) => {
    const root = div('ui entry'), list = div('entry__specs'), shown = performance.now();
    const pick = (spec: DeviceSpec | null, name: string, like: string) => {
      const b = el('button', 'entry__pick', el('span', '', name)); b.type = 'button'; b.dataset.spec = spec ?? 'keep'; b.append(el('small', '', like));
      if (spec === best) { b.classList.add('best'); b.firstElementChild!.append(el('i', '', '추천')); }
      b.onclick = () => {
        if (performance.now() - shown < 300) return; // a double press on the button before this page, which was in the same place
        const a = answer(kept, spec); if (spec) setAutoCap(null);
        // only the answer is written: whatever the player has never touched keeps following the defaults
        save('settings', { ...kept, ...a }); root.remove(); resolve(a);
      };
      list.append(b); return b;
    };
    for (const s of ['high', 'medium', 'low'] as const) pick(s, SPEC_NAME[s], LIKE[s]);
    if (own !== 'auto') pick(null, '지금 화질 그대로', QUALITY[own]);
    list.addEventListener('keydown', (e) => {
      const way = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (!way) return; e.preventDefault();
      const all = [...list.children] as HTMLElement[]; all[(all.indexOf(document.activeElement as HTMLElement) + way + all.length) % all.length].focus();
    });
    root.append(div('entry__panel entry__panel--spec', div('entry__brand', lamps(5), el('strong', '', 'FLASH ONE')),
      div('entry__body', el('h1', '', '기기 사양을 골라 주세요'), el('p', '', '레이스 화질을 여기에 맞춥니다. 홈 화면은 어느 쪽이든 똑같이 선명합니다. 설정에서 언제든 바꿀 수 있습니다.'), list)));
    document.body.append(root); (list.querySelector('.best') as HTMLElement).focus({ preventScroll: true });
  });
}
