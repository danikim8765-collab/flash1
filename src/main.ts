import { enter } from './ui/entry';
import { askSpec } from './ui/spec';
import { guess } from './render/engine/quality';
import type { DeviceSpec } from './core/types';
import { load, offerLegacy, recover, retire, watchDriver } from './game/docs';
import { loadCareer } from './game/career';
import { loadSeason } from './game/store';
import { openVault } from './game/vault';
import { defaultPlayer } from './sim/setup';
import type { LessonId } from './sim/school';
import type { Compound, WeatherMode } from './core/types';
import { CIRCUITS } from './track/circuits';

const canvas = document.getElementById('view') as HTMLCanvasElement;
const root = document.getElementById('ui') as HTMLElement;

function fail(msg: string) {
  document.body.insertAdjacentHTML('beforeend', `<div class="boot-fail"><h1>FLASH ONE</h1><p>${msg}</p></div>`);
}

// The live Game owns mutable career, profile and race objects. Acquire the
// exclusive writer before recovery, even for a guest. A stale tab cannot save
// on pagehide or race another tab to claim the same guest.
async function acquireGame(): Promise<boolean> {
  if (!navigator.locks) return true;
  return new Promise((resolve, reject) => {
    navigator.locks.request('flash-one/game', { ifAvailable: true }, lock => {
      resolve(!!lock);
      if (lock) return new Promise<void>(() => {}); // released when this document closes
    }).catch(reject);
  });
}

const probe = document.createElement('canvas').getContext('webgl2');
if (!probe) fail('이 브라우저에서는 WebGL2를 쓸 수 없어요. 크롬이나 엣지 최신 버전에서, 하드웨어 가속을 켜고 다시 열어 주세요.');
else if (!await acquireGame()) {
  fail('다른 탭에서 게임이 열려 있습니다. 기록을 보호하려면 그 탭을 닫은 뒤 이 화면을 새로고침해 주세요.');
} else {
  watchDriver(() => location.reload());
  window.addEventListener('pageshow', e => { if (e.persisted) { retire(); location.reload(); } });
  const spec = guess(probe) as DeviceSpec; // never more than "high"
  probe.getExtension('WEBGL_lose_context')?.loseContext();
  // what a crash has kept from reaching the browser's own store comes back first
  const boot = document.getElementById('boot')!;
  const lamps = Array.from(boot.children);
  const retry = document.createElement('button');
  retry.textContent = '다시 열기';
  retry.onclick = () => location.reload();
  const waiting = window.setTimeout(() => {
    boot.style.color = 'white';
    boot.replaceChildren('기기에 남은 기록을 확인하고 있습니다…',retry);
  }, 3000);
  try {
    await openVault().then(recover);
    clearTimeout(waiting);
    if (retry.isConnected) boot.replaceChildren(...lamps);
    await launch(spec);
    boot.remove();
  } catch (err) {
    clearTimeout(waiting);
    console.error(err);
    boot.remove();
    fail('게임을 불러오지 못했습니다. 연결을 확인하고 다시 열어 주세요.');
    document.querySelector('.boot-fail')?.append(retry);
  }
}

async function launch(best: DeviceSpec) {
  offerLegacy();
  if (load('school') || load('season')) {
    const { loadStory } = await import('./game/saga');
    loadStory(); loadCareer(loadSeason());
  }
  await enter();
  const told = await askSpec(best);
  const { Game } = await import('./game/game');
  const game = new Game(canvas, root);
  if (told && game.settings.spec !== told.spec) game.updateSettings(told); // the storage is full or closed: it counts for now all the same
  await game.start();
  // test hooks: ?auto=gp&c=hanbit&w=rain&laps=3&bot=0.95&skip=20&cam=tcam
  const q = new URLSearchParams(location.search);
  (window as any).__game = game;
  if (q.has('auto')) {
    const mode = q.get('auto') as any, duel = mode === 'duel';
    const p = [0, 1].slice(0, duel ? 2 : 1).map((i) => ({ ...defaultPlayer(i), compound: (q.get('tyre') as Compound) ?? 'S' }));
    game.bot = +(q.get('bot') ?? 0);
    game.startRace({ mode, circuitId: q.get('c') ?? CIRCUITS[0].id, laps: +(q.get('laps') ?? 3), difficulty: +(q.get('d') ?? 1) as any, weather: (q.get('w') as WeatherMode) ?? 'dry', grid: +(q.get('grid') ?? 10), cars: +(q.get('cars') ?? 20), players: p, lesson: (q.get('l') as LessonId) ?? undefined });
  }
}
