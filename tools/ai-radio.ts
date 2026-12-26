/** Prints everything the race engineer says to a simulated human. usage: npx tsx tools/ai-radio.ts marea dynamic 7 1 f [laps] */
import { RaceEngineer } from '../src/sim/engineer';
import { humanHooks, humanPlayers } from './ai-humans';
import { runRace } from './ai-recorder';
const [, , c = 'marea', w = 'dynamic', seed = '7', d = '1', h = 'm', laps = '5'] = process.argv;
const eng: RaceEngineer[] = [], hk = humanHooks(h), said: string[] = [];
const { stats } = runRace({ circuitId: c, weather: w as any, seed: +seed, difficulty: +d as any, laps: +laps, players: humanPlayers(h) }, {
  setup: (s) => { [...h].forEach((_, i) => eng.push(new RaceEngineer(s, i))); s.events.on('radio', (e) => { said.push(e.text); const v = s.playerCar(e.player)!; console.log(s.time.toFixed(1).padStart(6), `P${e.player + 1} L${v.st.lap} pos${s.posOf(v.st.id)} wear${Math.max(...v.st.wear).toFixed(2)} wet${s.weather.wetLine.toFixed(2)}`, e.tone.padEnd(4), e.text); }); },
  before: (s, dt) => { hk.before?.(s, dt); for (const e of eng) e.update(dt); },
});
console.log(said.length, 'lines,', new Set(said).size, 'different;', stats.cars.filter((q) => q.human).map((q) => `P${q.start}→P${q.pos}`).join(' '));
