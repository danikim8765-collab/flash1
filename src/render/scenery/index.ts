import * as THREE from 'three';
import type { CarState, QualityTier, WeatherState } from '../../core/types';
import type { Track } from '../../track/track';
import { TEAMS, isKorean } from '../../data/teams';
import { addCommonTiles, addThemeTiles, Atlas, KO, LATIN, SHOPS, VSHOPS } from './atlas';
import { buildBarriers, buildBoards, Edge, planPads } from './barriers';
import { surfaceTexture } from './surface';
import { CROWD_FRAME, crowdTexture, placeStands, standing } from './crowd';
import { Mats } from './materials';
import { buildGantry, buildPit } from './pit';
import { buildBridge, buildMarshals, buildService, buildSignage, Flyer, planBridges } from './props';
import { buildRoadside } from './roadside';
import { Site } from './site';
import { Stage } from './stage';
import { MAREA_BRIDGES, planMarea, planShore } from './mareaPlan';
import { planSilverstone } from './silverstone';
import { planLagos } from './lagos';
import { planSuzune } from './suzune';
import { planValfagne } from './valfagne';
import { TIERS, type Scenery, type WorldLike } from './types';
import { dressTheme, foliageFor } from './themes';
export type { Scenery, SceneryLight, WorldLike } from './types';

/** a macrotask without the 4 ms clamp of nested timeouts */
function breather(): () => Promise<void> {
  if (typeof MessageChannel === 'undefined') return () => new Promise((r) => setTimeout(r, 0));
  const ch = new MessageChannel(); let go: (() => void) | null = null;
  ch.port1.onmessage = () => { const g = go; go = null; g?.(); };
  return () => new Promise((r) => { go = r; ch.port2.postMessage(0); });
}
/** canvas text needs the web fonts; never wait long for them */
async function fonts(track: Track) {
  if (typeof document === 'undefined' || !document.fonts?.load) return;
  const signs = SHOPS.map((s) => s[0]).join('') + VSHOPS.map((s) => s[0]).join('') + track.corners.map((c) => c.name).join('') + track.def.nameKo + '달빛라면밤에더맛있다바람항공한빛전자그랑프리단청', ko = (track.def.korean ? signs : '') + TEAMS.filter(isKorean).map((t) => t.nameKo + t.motto).join('');
  const f = [document.fonts.load(`900 40px ${LATIN}`), document.fonts.load(`500 40px ${LATIN}`), document.fonts.load(`900 40px ${KO}`, ko), document.fonts.load(`700 40px ${KO}`, ko)].map((p) => p.catch(() => []));
  await Promise.race([Promise.all(f), new Promise((r) => setTimeout(r, 1800))]);
}

export async function buildScenery(track: Track, tier: QualityTier, world: WorldLike, onProgress?: (p: number) => void): Promise<Scenery> {
  const spec = TIERS[tier], theme = track.def.theme, breathe = breather();
  await fonts(track);
  const t0 = performance.now(); let idle = 0;
  const pause = async (p?: number) => { const a = performance.now(); if (p !== undefined) onProgress?.(p); await breathe(); idle += performance.now() - a; };
  const step = () => pause();

  const atlas = new Atlas(spec.atlas);
  addCommonTiles(atlas, track.corners, track.def, track.pitLimitKmh); addThemeTiles(atlas, theme);
  await atlas.finish(step);
  await pause(0.15);
  const mats = new Mats(spec, atlas, world, track.def.night ? 1 : theme === 'desert' ? 0.5 : 0, { river: '#a9b8b4', coast: '#aeb6ba', airfield: '#aab2b2', city: '#8f98a8', forest: '#9aa39f', desert: '#b5a694', ardennes: '#a4ada9', paulista: '#92adb0', satoyama: '#93b0a8' }[theme], spec.pbr ? await surfaceTexture(tier === 'medium' ? 256 : 512) : null);
  const site = new Site(track, 1000 + track.def.id.length * 77 + track.def.name.charCodeAt(0), world.terrainHeight, world.surfaceHeight);
  const st = new Stage(track, spec, atlas, mats, site);
  const edges = { 1: new Edge(track, 1), [-1]: new Edge(track, -1) } as Record<1 | -1, Edge>;
  await pause(0.2);

  // order matters: things that claim ground first
  planPads(edges, track);
  buildPit(st, edges, theme);
  const cape = !!track.def.terrain.cape, bridges = track.def.open || track.survey ? [] : cape ? MAREA_BRIDGES : planBridges(st, tier === 'low' ? 1 : 2);
  if (cape) planShore(st, edges);
  bridges.forEach((s, i) => buildBridge(st, s, theme, i));
  await pause(0.3);
  // a practice ground has no spectators and nobody who watches the clock
  const open = track.def.open;
  if (track.survey?.id === 'silverstone') planSilverstone(st, edges);
  else if (track.survey?.id === 'suzuka') planSuzune(st, edges);
  else if (track.survey?.id === 'interlagos') planLagos(st, edges);
  else if (track.survey) planValfagne(st, edges);
  else if (cape) planMarea(st, edges, bridges);
  else if (!open) placeStands(st, edges, theme, bridges);
  await pause(0.4);
  if (!open) { buildGantry(st, edges, theme); buildMarshals(st, edges); }
  buildSignage(st, edges);
  if (!open) buildService(st, edges, theme, !track.survey);
  await pause(0.45);
  const plants = await foliageFor(theme, spec);
  await pause(0.5);
  await dressTheme(st, edges, theme, plants, step);
  await pause(0.75);
  await buildBarriers(st, edges, theme, step);
  buildBoards(st, edges, theme);
  buildRoadside(st, theme);
  // clusters of people along the fences
  if (tier !== 'low' && !open) for (const c of track.corners) for (const side of [1, -1] as const) if (!site.pitSide(c.s1, side, 30)) standing(st, edges[side], c.s1 + 20, 70, track.def.street ? 1.0 : 2.8, track.def.street ? 0.5 : 0.35);
  await pause(0.85);
  const crowdTex = mats.own(await crowdTexture(theme, tier));
  if (plants) { mats.own(plants.texture); for (const k of Object.values(plants.kinds)) st.own(k.geo); }
  await st.finish(step, plants?.texture ?? null, plants?.tuft ?? null, crowdTex, CROWD_FRAME, track.def.night || theme === 'desert');
  const flyer = tier === 'low' ? null : new Flyer(st, theme === 'city');
  if (flyer) { st.group.add(flyer.mesh); flyer.update(0); }
  for (const f of st.ticks) f(0);
  st.group.userData.marks = st.marks;
  st.group.updateMatrixWorld(true);

  let triangles = 0;
  for (const m of st.meshes) { const g = m.geometry, n = (g.index ? g.index.count : g.attributes.position.count) / 3; triangles += n * ((m as THREE.InstancedMesh).isInstancedMesh ? (m as THREE.InstancedMesh).count : g instanceof THREE.InstancedBufferGeometry && isFinite(g.instanceCount) ? g.instanceCount : 1); }
  onProgress?.(1);
  const lit = { cur: 0 };
  return {
    group: st.group, lights: st.lights,
    stats: { buildMs: Math.round(performance.now() - t0 - idle), triangles, meshes: st.meshes.length },
    update(_dt: number, time: number, weather: WeatherState, cam: THREE.Vector3, cars?: readonly CarState[]) { mats.update(time, weather); if (cars) mats.passing(cars, cam); flyer?.update(time); for (let i = 0; i < st.ticks.length; i++) st.ticks[i](time); },
    setLights(n: number) { lit.cur = n; mats.u.uLights.value = n; },
    setFlag(s) { mats.u.uFlag.value = s === 'none' ? 0 : s === 'yellow' ? 1 : 2; mats.u.uExcite.value = s === 'chequered' ? 0.75 : 0.35; },
    setDuel(on: boolean) { st.setDuel(on); },
    dispose() { st.dispose(); flyer?.geos.forEach((g) => g.dispose()); mats.dispose(); st.group.removeFromParent(); },
  };
}
