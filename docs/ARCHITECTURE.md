# FLASH ONE: architecture and module contracts

A 3D open-wheel racing game in the browser. TypeScript + three.js (r188, `WebGLRenderer`, WebGL2) + plain DOM UI, bundled by Vite, hosted as static files (Cloudflare).
**Priorities, in order: 1. driving feel, 2. smooth on a student laptop (integrated GPU), 3. looks/sound like a console game.** Everything is original or procedural: no real teams, logos, drivers, circuits, no downloaded models/textures/sounds. The one exception are public-domain photographs (CC0) as material for the scenery: leaves, bark, ground, walls, clouds (`tools/photo/README.md`); no photographs of people, no downloaded 3D models. UI language is Korean with Latin broadcast codes.

## Conventions (do not deviate)
- Metres, seconds, radians. World Y up. `forward(yaw) = (sin yaw, 0, cos yaw)`, `left(yaw) = (cos yaw, 0, -sin yaw)`. A three.js object whose nose points to **+Z** gets `rotation.y = yaw`; its **+X is the car's LEFT**.
- **Everything lateral is LEFT-POSITIVE**: `d`, steer, yaw rate, curvature, bank (`bank>0` lowers the left side).
- Track space `(s, d)`: see `src/track/track.ts` (`track.at(s,d)`, `track.project(x,z)`, `track.surfaceAt`, arrays `hw, kerbL/R, runL/R, wallL/R, line, vRef`, `pit`, `corners`, `drs`, `brakeZones`, `terrain`, `groundHeight(x,z)`). Samples every ~2 m.
- Wheels: 0 FL, 1 FR, 2 RL, 3 RR. Car dims in `src/sim/spec.ts` (CG origin on the ground: front axle z=+1.95, rear axle z=-1.55, nose z=+2.95, tail z=-2.35, half width 0.98, wheel radius 0.36).
- Shared types: `src/core/types.ts` (CarState, SessionLike, RaceEvents, Settings…). Teams/drivers/compounds: `src/data/teams.ts`. Simulation: `src/sim/session.ts` (headless, no DOM).
- No allocations in per-frame code (reuse vectors/arrays). No `any`-typed public APIs. Strict TS; `npx tsc --noEmit` must be clean for your files.

## Ownership (parallel work: only edit files you own; need a change elsewhere → say so in your report)
| area | path | exports |
|---|---|---|
| core/track/sim/session, camera, input, game loop, integration | `src/core`, `src/track`, `src/sim/*.ts`, `src/game`, `src/input`, `src/main.ts`, `index.html` | lead |
| world engine: renderer, post, sky, light, road, terrain, wet road | `src/render/engine/**` | `Engine`, `World` |
| scenery props | `src/render/scenery/**` | `buildScenery` |
| cars, liveries, logos | `src/render/car/**`, `src/data/logos.ts` | `CarFleet`, `ShowroomCar` |
| effects | `src/render/fx/**` | `RaceFx` |
| audio | `src/audio/**` | `AudioEngine` |
| UI: menus, HUD, broadcast graphics | `src/ui/**`, `src/styles/**` | `UI` |
| AI drivers, race engineer radio | `src/sim/ai/**`, `src/sim/engineer.ts` | `createAiDriver`, `RaceEngineer` |

## Module APIs
```ts
// src/render/engine/engine.ts
export interface ViewSpec {
  camera: THREE.PerspectiveCamera;          // aspect already set by the caller? NO: engine sets aspect from rect
  rect: { x: number; y: number; w: number; h: number }; // fractions of the canvas, origin top-left
  focusCar: number;       // car id the view follows, -1 none
  speed: number;          // m/s, drives radial blur / vignette
  wetLens: number;        // 0..1 rain on lens
  scene?: THREE.Scene;    // render another scene (showroom) instead of the world
  pace?: Pace;            // with `scene`: at rest every pixel, while the camera turns fewer will do
}
export interface PrepareHook { (camera: THREE.PerspectiveCamera, view: ViewSpec, index: number): void }
export class Engine {
  constructor(canvas: HTMLCanvasElement, settings: Settings);
  readonly renderer: THREE.WebGLRenderer; readonly scene: THREE.Scene;
  readonly tier: QualityTier;               // of the races ('auto' → what the player said about the machine, or a guess)
  readonly homeTier: QualityTier;           // of the garage: never goes down with the races
  stale: boolean;                           // the canvas has to be drawn again even if nothing has moved (resized, settings, context lost)
  rest(): void;                             // nothing was drawn this time, on purpose
  readonly beforeView: Set<PrepareHook>;    // called before each view is rendered (LOD, camera-bound effects)
  applySettings(s: Settings): void;         // live, may rebuild render targets/shadow maps
  setSplit(viewCount: number): void;        // lets the engine lower cost per view
  resize(): void;
  loadWorld(track: Track, onProgress?: (p: number, label: string) => void): Promise<World>; // disposes the previous world
  render(views: ViewSpec[], dt: number): void;
  readonly stats: { fps: number; frameMs: number; calls: number; triangles: number; scale: number };
}
export class World {
  readonly group: THREE.Group; readonly sun: THREE.DirectionalLight;
  /** shared uniforms other materials may use: uTime, uWet, uRain, uNight, uSunDir, uFogColor … */
  readonly uniforms: WorldUniforms;
  readonly envMap: THREE.Texture;           // also set as scene.environment
  update(dt: number, time: number, weather: WeatherState, focus: THREE.Vector3[]): void;
  dispose(): void;
}
// src/render/scenery/index.ts
export function buildScenery(track: Track, tier: QualityTier, world: World, onProgress?: (p: number) => void): Promise<Scenery>;
export interface Scenery { group: THREE.Group; update(dt: number, time: number, weather: WeatherState, cam: THREE.Vector3): void;
  setLights(lit: number): void;             // start gantry: 0..5 red lights
  setFlag(state: 'none'|'yellow'|'chequered'): void; // marshal panels
  dispose(): void; }
// src/render/car/index.ts
export class CarFleet {
  constructor(scene: THREE.Scene, cars: CarState[], tier: QualityTier);
  /** poses from CarState. Call once per frame. `damage` = session.damage: the parts lying on the road */
  update(dt: number, weather: WeatherState, night: boolean, damage?: { pieces: readonly Piece[] }): void;
  /** per view: LOD by distance, hide helmet/halo parts for cockpit, etc. Hooked into engine.beforeView */
  prepareView(camera: THREE.PerspectiveCamera, focusCar: number, mode: CameraMode): void;
  /** world position/orientation helpers for cameras: 'eye' (driver), 'tcam' (above airbox), 'nose' */
  anchor(carId: number, which: 'eye' | 'tcam' | 'nose', outPos: THREE.Vector3, outQuat: THREE.Quaternion): void;
  /** time-trial ghost: translucent car driven by explicit pose */
  setGhost(pose: { x: number; y: number; z: number; yaw: number; pitch: number; roll: number; steer: number; dist: number } | null): void;
  /** pit crew / jacks around a car while pit.phase==='box' may live here */
  dispose(): void;
}
export class ShowroomCar { readonly group: THREE.Group; setTeam(teamId: string, seat: 0|1): void; update(dt: number): void; dispose(): void; }
// src/render/fx/index.ts
export class RaceFx {
  constructor(scene: THREE.Scene, track: Track, cars: CarState[], tier: QualityTier, world: World);
  update(dt: number, time: number, weather: WeatherState): void;
  prepareView(camera: THREE.PerspectiveCamera, view: ViewSpec, index: number): void; // camera-bound rain etc.
  crash(e: Crash): void; torn(p: Piece, force: number): void; clatter(p: Piece, speed: number, broken: boolean): void; // one per event of the same name
  confetti(x: number, y: number, z: number): void;
  setTier(t: QualityTier): void; clear(): void; dispose(): void;
}
// src/audio/index.ts
export interface Listener { carId: number; mode: CameraMode; pos: THREE.Vector3; forward: THREE.Vector3; pan: number /* -1..1 for split screen */ }
export class AudioEngine {
  constructor(settings: Settings);
  unlock(): Promise<void>;                  // call from a user gesture
  startRace(session: SessionLike & { events: Emitter<RaceEvents> }): Promise<void>;
  update(dt: number, listeners: Listener[]): void;
  stopRace(): void; setPaused(p: boolean): void; applySettings(s: Settings): void;
  ui(kind: 'move' | 'select' | 'back' | 'start' | 'toggle' | 'error'): void;
  music(which: 'none' | 'menu' | 'results'): void;
}
// src/ui/index.ts: see docs/UI-CONTRACT.md
// src/sim/engineer.ts
export class RaceEngineer { constructor(session: RaceSession, playerSlot: number); update(dt: number): void; } // emits 'radio' events
```

## Picture pipeline (`src/render/engine`, medium and up)
1. **Mirror** (`mirror.ts`): only while the road is wet (`world.wantsMirror`). The scene is drawn once more from below the road plane into a small HDR target with mips; `groundShader.ts` reads it through the ripples. `cam.userData.mirror` marks that camera, `object.userData.noMirror` keeps an object out of it (ground, rain, particles, skids). `ViewLod` draws only near things for it (`mirrorNear`, `mirrorFar`). Buildings put in a remote cell (`stage.cellAt(x, z, true)`, SUZUNE's village and park beyond 150 m from the road) stay out of it and cast no shadow. It fades in with `uWet`, so rain never makes the road jump.
2. **Scene** into an HDR target with a depth texture.
3. **Depth passes** (`air.ts`): contact shade (½ res) and either lamp-lit mist at night or sun shafts by day (¼ res), each followed by an exact 4×4 blur that removes the dither.
4. **Composite** (`post.ts`): lens drops, speed blur, edge AA, contact shade, mist, bloom, filmic contrast in stops around mid grey, split tint, curve, vignette, grain, dither. All numbers per circuit and weather live in `looks.ts` (`mist, shafts, shade, bloomTint, vignette, grain, flood, mirror`): tune there, not in shaders.

Cost switches are in `TierParams`: `mirror` (size), `ao` (taps), `air` (steps); 0 = off, and low has all three off. The mirror follows the dynamic resolution. `Post.prepare()` compiles the depth passes when the tier is set, never during a race.

Light from the street: `lightmaps.ts` bakes lamps and signs into `uAirMap` (linear, top view, with mips). Mist, spray, props, walls and the car paint (`car/material.ts`, `streetUniforms()`) all read that one map, so a new sign lights everything around it by itself.

Photographs: `render/photo.ts` loads `render/photo/*.webp`; a picture that cannot be had gives `null` and the caller paints a plain stand-in, so a circuit always loads. What the race colours differently from the loading film is in `engine/raceLook.ts`, never in `LOOKS` or `PALETTES`, which the film shares. People on banks stand on `site.drawn(x, z)`, the ground as the meshes show it.
Surfaces: `scenery/surface.ts` holds brick, concrete, metal (photographs) and stone (normal, albedo, roughness) in one texture array for the `pbr` tiers. Rooms behind windows and shop shelves are ray-cast in `towers.ts`. Small wall clutter goes through `Stage.propKind()/prop()` (one instanced draw per kind).

Night colours: amber and warm white carry the picture, cyan/red/green are accents. No pink light: it turns the haze pink.

## What is drawn, and how often
Nothing is drawn that nobody can see. `node tools/frames-check.cjs [url]` counts the pictures on pretended 60, 120 and 144 Hz screens against a build; run it after touching any of this.
- **Limit** (`src/core/pacer.ts`): "프레임" is a limit, also on a fast screen. Every nth refresh is drawn, so the intervals stay even: 60 on a 120 Hz screen, 72 on 144 Hz. `Pacer.goal` is what dynamic resolution aims at: a 60 Hz screen set to 120 is not slow. The film on its worker has a pacer of its own.
- **Standing pictures**: pause and the countdown after it are drawn when `engine.stale` is set, and once a second in case nobody said so (`Game.freeze`). Whoever changes the picture of a standing race has to set `stale`.
- **Garage** (`Watch` in `src/render/glance.ts`): before each frame a few marks on the car and the wall, all lights and `ShowroomCar.rev` are compared with the last picture that was drawn. Less than half a pixel of movement is not worth one. The reflection in the floor and the shadow stay longer still. New things in the garage that move by themselves go into `stir` (every frame), new lights into `lights` (`news` in `render/car/showroom.ts`), new looks of the car raise `rev`.
- **Two qualities**: the races have `engine.tier`, the garage `engine.homeTier` (`homeTier()` in `quality.ts`): as sharp as a tablet's "high" or a computer's "ultra" whatever the races use. `Engine.use` changes over, behind a held picture. At rest the garage always gets every pixel, dynamic resolution works only while it moves. Only `?q=` and a machine without a graphics card lower it.
- **The machine** (`src/ui/spec.ts`): asked once per device, between the login and the game, also of those who have played before. `settings.spec` is where "auto" begins; `autoCap` still takes it down if the races stutter. The recommendation is `guess()`. Safari says "Apple GPU" on every device, so a tablet is guessed as medium.

## How it moves (`src/core/spring.ts`, `src/render/shot.ts`, `src/ui/motion.ts`)
The car is on the screen from the first menu to the results; only the world round it changes.
- **Shot**: a camera described from the car (turn, height, distance, lens, where the car sits on the screen). `readShot` writes any live camera down as one, `placeShot` turns it back, so a camera can take over from another without the picture jumping. `ShotRig` = one spring per value: a new goal in the middle of a move bends it, never restarts it.
- **Garage** (`src/game/showroom.ts`): `STAGES` holds one shot per menu page. Pages call `host.stage(name, { keep, circuit })`: `keep` changes the place but not the side of the car the player has turned to, `circuit` hangs the track over the car as one ribbon of light (`circuit3d.ts`, one draw call). Car and room turn under a fixed camera, so the lights follow it.
- **Hand** (`src/render/turntable.ts`): what the player's hand adds to a shot: round, over, nearer. It knows neither pointers nor three. `turnable` (`src/ui/turn.ts`) makes its moves out of mouse, one finger, two fingers and the wheel, and tells a short press from a drag; it acts on the `click`, so nothing falls through to the next page. A screen that wants the car turned calls `turnable(page, host.hand, …)` and gets a line in `HAND` (`src/game/showroom.ts`): `MENU` = only round, `LOOK` = also over it and up to `air` metres from the bodywork. The camera walks round a box a little larger than the car, so it never enters it. When another page calls the camera, `ShotRig.adopt` takes the turned picture over and glides on from there, and the hand starts again at nothing. The tier of the races never changes this room. On a narrow screen `roomy` keeps the whole car in the picture, and a tablet turned over keeps the side the player had turned to.
- **Floor of the garage** (`render/car/showroom.ts`): the car is drawn once more from below it. `mirrorCam` (`shot.ts`) makes that camera; a shot moved up in the picture (`y`) has to be moved down in the floor, or the reflection runs past the edge of its picture and is drawn out into stripes.
- **Veil** (`Veil` in `motion.ts`): the last frame (`engine.still`, right after `render` in the same task) stays up while the world behind it is exchanged. `melt` when the car stands in the same place in both pictures (garage to grid, results to garage), `slash` for a cut. It moves on the compositor alone, so it keeps running while a circuit is built.
- **In the race**: `IntroCamera` is one curve from the garage's last picture to the chase camera. `CamBlend` glides between two live cameras round the moving car (`C`, skipping the fly-by). `OrbitView` takes over at the flag. Cuts tear the picture sideways for a blink (`ViewSpec.whip`).
- **Lens**: `CameraRig.punch(deg/s)` throws the FOV on a spring (boost, DRS, shift, launch, places won, records); `hold` rests it off its normal (closer with every start light); `kick(force, side)` shakes and shoves. All of it scales with the camera-shake setting. None of it touches the car.
- **Interface**: screens slide in item by item (`enter`, `data-in`, `data-at`) and leave together in 0.13 s; input goes to the new page at once. `roll` runs numbers up, `pop` and `nudge` answer a press or a change. Two dark panes with a slanted edge (`Page.pane`) stretch from page to page. Slant everywhere: 12 degrees on graphics, 7 on panes.
- **HUD**: `Burst` (`burst.ts`) for a place won or lost and for records: over the road's sky, 1.0 to 2.3 s, with light at the picture's edges. The position turns over once a change has held for 0.22 s.
- `prefers-reduced-motion`: every helper above returns at once or sets the end state.

## Close-up car (`src/render/car/hero/`, `src/render/car/showroom-car.ts`)
Two models share one set of skins (`shape.ts`, `front-wings.ts`): the race car (`body.ts`, three distances, twenty at once) and the close-up car of the menus and the garage. Detail goes into the second only; the race car pays nothing for it. The loading film still shows the race car.
- **Assemblies**: `ASSEMBLIES` in `hero/index.ts` lists what comes off: id, Korean name, the slots it depends on, the way it is pulled, whether it is `inner` (engine, battery: made only once the car is opened). Each is one mesh in car space. The wheels are `WHEELS`. A screen that takes the car apart uses `ShowroomCar.assemblies`, `place` and `pose`; it needs no new geometry. The battery sits beside the engine in the left sidepod; airbox and camera stay on the survival cell.
- **A new front wing** is one entry in `FRONT_WINGS` and one part in `data/parts.ts` (there is room for 32). Both models, the garage and the crash pieces take it from there.
- **Building**: `HeroParts.fit(kit, inside)` returns only the meshes a change of parts touches. It runs in `hero/worker.ts` (on the page itself where there is no worker), so nothing stutters when a part is fitted; until `car.ready` the room stays dark. A mesh without a shape must stay invisible: three would compile the paint without smooth normals and keep that shader.
- **Helpers** (`hero/builder.ts`): `skin` (a panel with rolled edges and an inside), `plate`, `aerofoil`, `sweep`, `seam`, `screw`, `sticker`. Anything one can look into needs an inside or a cap. `hero/shade.ts` bakes the ambient light per vertex while building.
- **Surface** (`hero/surface.ts`): carbon weave, orange peel, scratches, dust, seams and heads of screws are worked out per pixel from `aFx` and a grain texture, and fade before they get smaller than a pixel. It is the same paint shader as the race car's with `CAR_HERO` on.
- **Look at it** in `dev/car.html?view=showroom&team=mirae&tier=high`. `tests/car-model.test.ts` holds the size, the triangle budget, what a part may change, and that nothing sticks out of the sidepods. Hangul is for the Korean team only, and there are no real brands.

## Crash damage (`src/sim/damage.ts`, `src/render/car/wreck.ts`)
- **One list, one clock.** `DamageModel` keeps a log of blows, repairs and kicks with their race time. The race adds to it and calls `advance(time)`; a replay calls `play(t)`, jumps are `seek(t)` (silent). Everything follows from the log: `CarState.dmg` (dents, scuffs, how loose each part is) and `pieces` (parts on the road, 120 Hz rigid bodies that stand on their real outline). So a replay needs nothing recorded, and `tests/damage.test.ts` checks that it is the same to the last digit.
- **How hard is hard** is all in `HURT` (closing speed in m/s): below 3.5 only paint, then dents; `CarDamage.part` runs from 0 (firm) over loose (`LOOSE`) to 1 (gone). Front wing parts are paid in the same coin as `CarState.wingDamage`, which stays the only damage a driver feels. It never changes how the cars collide.
- **Who**: `Contact` in `collision.ts` and `StepEnv.onTouch` report where on each car it happened. A flank against a wall touches at the front wing, the sidepod and the rear wing; a car's nose touches in one place.
- **Looks**: cars share one mesh. `Wreck` writes one row per car and per loose piece into a float texture; `iB.x` is the row + 1, 0 = whole (the shader then skips all of it). The vertex shader bends the body and hangs the parts, the fragment shader draws scratches, chips and cracks. The shadow uses the same code. `bent()` in `damage.ts` is the same sum for the feet of the pieces: change both.
- **Effects and sound** listen to `crash`, `partOff` and `clatter`, which a replay sends again. Rattling, dragging and grinding read `CarState.dmg` every frame (`carVoice.ts`, `RaceFx.grind`). `collision` and `wall` remain for camera, radio and rules.
- **Repair**: `fix(car)` in the pit box (halfway through the stop, new parts slide on) and whenever a car is put back outside a race; `reset()` for a new try, `rewind()` for going back in practice.
- **Look at it**: `node tools/crash.cjs shots/crash "front15,side8,rear20,scrape3" --clean 1 --views wingL,podL,tail`. Listen: scenes `impacts` and `loose` of `tools/audio-check.ts`.

## Front wheels that are seen to turn (`src/render/car/steer.ts`)
- `CarState.steerAngle` is what the physics uses: under 7° at speed, and back near 0 in the middle of a long corner although the driver still holds the wheel over. Drawn as it is, the wheels look welded on. `wantedLook()` adds a multiple of the front slip angle (= what the driver asks for): nothing at walking pace, all of it from 24 m/s. Only `CarFleet` reads it, never `src/sim`.
- The steering wheel in the cockpit follows the same angle (`handsFor`), so hands and wheels always agree. In the pit box the wheels stand straight for the crew. A wheel bent by a crash steers from where the blow left it (`wheelYaw`).
- `LOCK` (18°) is as far as a tyre can turn without running into the track rod, bent wheels included. Change the wheel, the suspension or the front wing and `tests/steer.test.ts` tells whether it still fits. The wishbones end inside the brake drum, which turns with the wheel.
- The replay records the sideways speed `v` because the front slip angle needs it. The time trial ghost has no steering on record and keeps its wheels straight.

## The ground remembers (`src/sim/ground.ts`)
- One grid in track space (0.5 m across, one row per track sample) holds rubber, crumbs / pressed grass, soil / torn grass and how far cars have dried the road. **Everything reads that one grid**: grip (`Vehicle.feel`), the AI (`Ground.ahead` through `roadAt` / `roadOn`), the pedal help (`Vehicle.footing`), the picture (`uRoad`, uploaded a few rows per frame by `render/engine/roadState.ts`) and through `CarState.crumbs / pool / dirt` the particles and the sound. Never give one of them its own idea of what is slippery: what cannot be seen must not cost grip.
- The dry line is worth exactly what it was before (≥ 0.99). Marbles beside it, soil dragged onto it, standing water in `basin`s and wet rubber cost grip; on slicks grass is .43 dry and .15 wet, whatever the compound does with water on asphalt.
- `CarState.dirt / pick / flat` sit on the tyre: soil and crumbs come off within a few hundred metres, a flat spot stays until new tyres are fitted.
- `Ground.bite` scales all of it: 0 in the driving school (nothing changes there at all), less on the easy levels, and a player who drives with help gets a milder share (`Vehicle.feel`).
- How a wheel moves decides what it leaves: `roll` in the simulation, `WAY` (roll, lock, side, spin) in `render/fx/skids.ts`, `loose` in `render/fx/index.ts`, the loops in `CarVoice.road`. Slicks have no pattern, only I and W print grooves.
- Replays start from the last of ten pictures of the ground taken during the race and let the wheels add their marks again; `end()` puts the live one back.
- `render/scenery`: verge plants, flags, leaves and fences move in the vertex shader from wind and the four nearest cars (`uCars`); wear on walls and boards is procedural. No extra draw calls.

## Words on the screen (`src/ui`)
Written like a console game, not like a manual. A thing has a **name, a picture and at most one live figure**; there is no line underneath that explains it. If a name needs explaining, find a better name.
- Big choices are tiles (`tile()` in `parts.ts`): picture, name, optional figure. What an assist level leaves to the player is shown by `hands()`: wheel, brake, gas, gate. Keys are shown as caps (`keycaps`), never spelled out.
- Notices, verdicts and results: at most a few words, then the number (`브레이크 12m 늦음`, `▲4`, `+0.35`). No full stops; `tests/school.test.ts` holds the lesson verdicts to that.
- Help (`src/ui/help.ts`) is six cards: a moving picture, a name, the keys, and when to use it in three words at most. The keys follow who is playing (alone, 1P and 2P).
- The race engineer still speaks in sentences. `brief()` in `hud.ts` puts only the first one on the screen, the voice reads all of it.

## Steering on keys (`KeySteer` in `src/sim/vehicle.ts`)
A key is on or off, so **how long it is held is the amount**. The wheel starts slowly and gathers pace, more so at speed: 0.1 s at 300 km/h moves the car about 1 m, 0.2 s about 4 m, holding on reaches full grip in 0.6 to 0.8 s. The chase camera follows on a spring, so the car turns first and the world swings after it. Measure with `npx tsx tools/twitch.ts` before and after touching either; `tests/handling.test.ts` holds the limits. `Settings.keySteer` is the player's own taste (1 = as designed).

## Steering with the mouse (`MouseWheel` in `src/input/mouse.ts`)
`Settings.steerBy = 'mouse'` turns the wheel by how far the mouse moves: 26 % of the window's width (at most 380 px) from straight to full lock, linear all the way, no curve and no dead zone. Full lock is an end stop: pushing on adds nothing, so the first movement back already turns back. Within 4 % of straight a hand that lies still settles to straight.

The cursor is held by the browser (pointer lock) so that it never runs into the edge of the screen. `Input.expect()` asks for it while the start button is still a fresh gesture, `seize()` asks again after a refusal and with every key or click. Escape makes the browser let go without telling the page about the key, therefore **losing the lock while driving is what pauses**. Without the lock the same moves are read off the cursor; `unit` keeps both equally fast where `movementX` counts screen pixels.

While `Input` holds the mouse, `<html>` carries `wheeling`: no cursor, no clicks on the HUD, mouse prompts instead of keys (`keyOr`), and `host.wheel()` feeds the small wheel with its gauge (green on the notch = straight, red = end stop). Left button brakes, right button accelerates, the scroll wheel shifts. Steering keys win while held. Duels stay on the keys. Measure with `npx tsx tools/novice.ts --mouse 1`.

## Performance budget (integrated GPU, 1080p-ish, "medium", 60 fps)
≤ 180 draw calls and ≤ 450 k triangles per view with 20 cars (≤ 480 k in the wet, mirror included); ≤ 1 shadow-casting light; ≤ 60 MB textures; JS ≤ 4 ms/frame. Merge/instance aggressively, chunk long geometry for frustum culling, avoid transparent overdraw, no per-frame material compile. "low" must drop post, shadows and dense props and be ~3× cheaper.
Load time to first race ≤ ~4 s of CPU on a laptop; build heavy things in slices (`await` between steps) so the loading bar moves.

## Working in this repo
- `node_modules` is installed. Run your own dev server on **your assigned port**: `npx vite --port <port> --strictPort` (background) and kill only that process when done. HMR is off.
- Put your test page in `dev/<area>.html` + `dev/<area>.ts` (use `dev/harness.ts` for a real running race). Set `window.__ready = true` when a frame has been rendered. Screenshot with `node tools/shot.cjs "http://127.0.0.1:<port>/dev/<area>.html?..." shots/<area>-x.png` then **look at the PNG with the Read tool and iterate**. This machine has no GPU (SwiftShader software rendering, 4 shared cores), so a frame may take seconds: render few frames, keep viewport ≤1280×720, never judge fps here; judge draw calls/triangles/shader cost instead.
- Several other agents are working in the same tree at the same time: never run git commands that change state, never touch files you don't own, ignore type errors in other people's folders.

## Help with the pedals (`RaceSession.help`, `keepOn`)
- `assists.autoGas` is on for new players: the car accelerates, the player brakes and steers. `assists.autoBrake` adds the brake. `assists.guide` (0..1) leans the wheel back only when the car is about to run off. All three are for player cars only; `AI_ASSISTS` and `PLAYER_ASSISTS` have them off, so AI cars, lessons and the measuring tools stay numerically the same.
- The safe speed is taken from where the car is: `track.vRef` on the racing line, `track.vMid` (tighter, much slower) 3 m away from it. Numbers are in `HELP` in `src/sim/session.ts`.
- With only the gas on automatic, a net brakes at `HELP.net` times the safe speed. It must stay loose enough that braking in time is clearly better than not braking at all.
- On the easiest level (`LEVELS[0].wait`) cars ahead of the best-placed player slow down, more the further away they are. The other levels wait for nobody.
- `npx tsx tools/novice.ts` drives like somebody who has never played (late eyes, wrong braking points, middle of the road). Run it before and after touching any of this; `tests/help.test.ts` holds the limits.
- `Profile.way` marks that the question about how to drive has been answered. Settings saved before `autoGas` existed are completed in `loadSettings`.

## Gears by hand
- `SHIFT` in `src/sim/vehicle.ts` holds every number. The automatic is the default and must not change: manual rules run only when `!assists.autoGear`, so AI cars and automatic players stay numerically the same (`npx tsx tools/gears.ts`, `tests/school.test.ts`).
- An upshift is graded into `CarState.shiftGrade` (`clean` = fifth lamp lit, not yet stuck on the limiter). Clean shifts keep the drive; early and late ones lose it. A downshift the engine would not survive waits 0.2 s, then is refused (`denyT = 0`).
- The way down needs nobody: at `SHIFT.drop` the gear goes in by itself, but it never undoes a change up before the car has slowed. It comes late on purpose, so a driver who changes down first still gets more into the battery. `assists.autoDown: false` turns it off; the two lessons about gears do.
- Goal: good hands gain 0.2 to 0.5 s a lap, careless ones (late on the way up) lose that again. Lamps use `revsOf(car)`, not `rpm`, because wheelspin must not light them.

## The first circuit and the practice ground (`src/track/circuits.ts`, `src/track/yard.ts`)
- `CIRCUITS[0]` is what a new player gets: **Beodeulnae** (`beodeul`, theme `river`), 20 m wide, nine open corners, `easy: true`. Tests ask an easy circuit for smaller differences, never for none. The other four are as they were.
- **The yard** (`YARD`, id `yard`) is a place, not a circuit: it is found by `circuitById` and is in no list. `open: true` turns the inside of its loop into one paved field. What that changes in `Track`: `inner` (the side the field is on), `yard` (its barrier as a capsule), `room(x, z, dx, dz)` (metres to the barrier), `sides` (where a wall stands), and `project` searches again from scratch there, because the middle belongs to both straights.
- `yardPlan()` is the one list of cones, rings, words and lines; `decals.ts` paints it, `src/render/cones.ts` stands the cones up and knocks them over. Easy level: `helpInYard` turns away from the barrier when nobody steers. The driving help (`assists.guide`) is always 0 here, whatever the mode: `assistsFor` in `src/game/assists.ts` is the one place that decides what of the settings counts in a session. The stored settings are never touched. No laps, no records; rewind goes back four seconds. `tests/yard.test.ts`.

## A pit exit with a road of its own (`track.exit`, `src/track/track.ts`)
- Only Valfagne has one (`survey.exit`); everywhere else `track.exit` is null and nothing asks for it. The way out runs through the inside of the hairpin, where the nearest point of the lap jumps from one leg to the other. So the lane has its own frame there (`exit.way`: s and d run on evenly), and from `run0` to `run1` it lies behind the barrier of the road.
- `exitRail(s)`, `exitCorridor` and `exitFlare` say where its rails are, for both sides of them. `exitLane` in `valfagne.ts` draws the rails from the same numbers, and `exitGaps` opens the barrier of the road where the lane passes. Change one and look at the other.
- `tests/spa-exit.test.ts`: 20 cars out in dry and rain without a jump, and 260 cars thrown at the rails from both sides.

## Hills (`def.relief` in `circuits.ts`, `src/track/track.ts`, `src/sim/vehicle.ts`)
- Only circuits with `relief` have them (`eisental`, the surveyed ones, the practice ground). Everywhere else `track.rise` is zero and the car, the drivers and the pictures work exactly as before: check with `npx tsx tools/digest.ts <id>`, the numbers must not move when hills are changed.
- `track.rise` is how sharply the road bends upwards (+ in a dip, − over a crest). Each axle has its own spring over it: `CarState.press` (1 = as on the flat, 1.5 = one and a half times the weight in the hollow, 0.4 = nearly weightless) and `air`, both `[front, rear]`. Grip, braking, steering, bottoming sparks, engine and wind sound, the camera and the pad all read those two.
- Planned speeds must not count on all of it: `track.trust` is a careful reading of `rise` (looks `TRUST.reach` metres each way, believes 30 % of a dip and 130 % of a crest). `speedProfile`, the help and the drivers use it. After changing `TRUST`, relief or the car, run `npx tsx tools/hills.ts <id>` and the tests in `tests/hills.test.ts`.
- `loom()` in `src/game/cameras.ts` narrows the lens when the road ahead stands up like a wall, so that a climb looks as steep as it is.

## The cape of Punta Marea (`src/track/cape.ts`)
- `def.terrain.cape` shapes the land behind the barriers as a cape: sea on the right of the road all the way round, a bay with a town on its far shore in the north. It is drawn only: the road, the run-off, the barriers and the physics do not read it, so the lap must stay the same to the digit (`tools/digest.ts`, only the hash of the track changes because it includes the land).
- The sea lies at `CAPE.sea` (3 m), not at 0: close under the start straight, so that the water shows above the wall from the chase camera. Whatever stands in or beside the water is placed from there. All other seas stay at 0.
- The scenery is planned in `scenery/mareaPlan.ts` (where the low wall runs, where the stands are: always inland), built in `mareaSea.ts` (harbour, beaches, boats, rocks), `mareaTown.ts` (houses) and `marea.ts`. The shore side stays low on purpose; put nothing between the road and the water that closes the view for long.

## Measured circuits (`src/track/survey.ts`, `src/track/spa*.ts`, `tools/spa`)
- `def.survey` replaces the drawn corner polygon by a surveyed centre line, both widths, heights, kerbs and the land around it (heights, woods, buildings, car parks). `spa.data.ts` and `spa.line.ts` are generated: never edit them, see `tools/spa/README.md` for the sources, the licences and how to make them again. Hand-set things (corner spans, kerbs, painted run-off, sectors) are in `spa.ts`.
- On these circuits the two sides of the road differ: `track.laneL/R` (the white lines), `rideL/R` (how far over the kerb the line may go), `apronL/R`, `paintL/R`. **These arrays are empty on all other circuits.**
- `src/render/engine/landmask.ts` paints woods, meadow and gravel from the survey into one texture, and closes the woods with a roof of tree crowns from `ROOF_FROM` metres behind the barrier; single trees (`src/render/scenery/valfagne.ts`) stand only in front of it. `joinTiles` puts neighbouring pieces of land together: a big country in small tiles costs too many draw calls.
- A survey may have an `entry` (`silverstone.data.ts`): a way into the pits that leaves the lap altogether and rejoins the pit lane further on. It becomes `track.cut` with its own geometry; its cars keep a distance `s` between where it leaves and where it joins, and `|d|` near 55 m, where the lap itself has nothing. `at`, `project`, `corridor` and `pitRoad` know it, so cars, helpers and pictures need no special case; `track.isle(i)` says where grass, not tarmac, lies between lap and lane.
- **A lap that runs over itself** (`Survey.over`, `suzuka.data.ts`): becomes `track.deck`, the stretch `i0..i1` that is a bridge. Two roads share one place on the map there, so a place alone does not say which one is meant:
  - A car always looks on from where it was (`project(x, z, hint)`), which cannot jump from one road to the other. Whatever has no last place passes its height (`project(x, z, -1, out, y)`); without a height the road on the ground is meant, because that is where things stand.
  - Contacts, slipstream, the drivers' eyes and the standings compare cars by `s`, so the two roads never mix. Whoever compares by distance on the map has to look at the height as well, as `Damage.sweep` does for parts on the road. `track.apart(i, j)` says that two samples lie over one another, for whoever keeps parts of the lap away from each other (walls, verges).
  - `track.snug(i)` is 1 close to the crossing: the land comes right up to the barriers there. The ground under the bridge is a finer piece of land (`Survey.patch`, 4 m); the deck, its walls and the banks beside it are built in `scenery/suzune.ts` (`crossing`).
  - The maps draw the upper road over the lower one (`CircuitMap.over`, `minimap.ts`).
  - On all other circuits `deck` is null and nothing of this runs. `tests/suzuka.test.ts` drives two streams of cars over and under one another.
- The credits (`public/credits.html`, linked from the circuit card) must name every source that is used.

## Showing DRS (`src/ui/wing.ts`, `RaceSession`, `Vehicle`)
The wing shuts by itself, at the end of the zone or with the first real braking. `CarState.drsLeft` is the metres to that end, 0 where it may not open. `Wing` shows the state in two places that need no searching: a plate under the car whose bar runs out exactly where the wing shuts, and green rails at both borders of the view for as long as it is open. Shutting has its own look and sound, and the plate says so for 1.1 s. `tests/controls.test.ts` and `npx tsx tools/drs.ts` check when it opens and shuts.

## Licenses, missions and garage
- `src/game/career.ts` stores the wallet, parts, license and mission bests, upgrades and two looks in `flash-one/career`. Engine levels from before there were parts come back as engines (`partsFrom`). The initial load carries over `school` medals and converts the saved season's crew progress once. New license bests still update the legacy key. The season, time trials and ghosts keep their storage keys.
- `MissionRun` in `src/sim/mission.ts` observes a regular race after each simulation step. The terminal result is latched. The race-to-results transition grants credits before the skippable presentation. A better medal pays in full, the same one about a third. A license pays once per test.
- **Parts** (`src/data/parts.ts`): every part is a few physical numbers (`Build`), so the car, the garage's figures and the computer's sums share one source. The team is the base car (`power`, `aero`), `buildOf(kit, roomFor(team))` goes on top: the weakest car takes all of a part, the best a little more than half. They count in season, mission and a Grand Prix driven alone; duel, time trial, practice and licence are equal cars. `src/data/gen/fit.ts` holds what each part is worth per circuit; after a change to parts, car physics or circuits run `npx tsx tools/fit.ts`. Prices, crew (up to 0.60 s, floor 1.70 s) and tyre care (6 %) are in `career.ts`. See `tests/parts.test.ts`, `tests/crew.test.ts`.
- **Parts in the cells** (`src/game/bench.ts`, `src/render/workshop/bench.ts`): a second, small WebGL context whose canvas moves into the cell under the cursor and turns the part there; all other cells keep a picture taken once (`.p3__s`). Wings and wishbones are cut out of the car's own body with the team's paint on (`car/piece.ts`), the engine is the workshop's (`unitGeometry(n, true)`), brakes, springs and batteries are built to the car's sizes and colours (`workshop/pieces.ts`). Shapes come from a worker (`shapes.worker.ts`), shaders are compiled off the main thread, and never more than one step is done per frame. The live part is drawn every second frame on `low`, less often when frames get long, not at all when nobody looks. A race closes it (`close()`). Without a second context the drawings (`src/ui/partpics.ts`) stay. Look at all of them in `dev/parts.html` (`?slot=all`, `&edge=1` checks the framing).
- **Parts on the car that races** (`src/render/car/body.ts`): one mesh per distance holds all shapes. `fixed()` is the team's car, `PIECES` the variants of a slot from the tables `FRONT_WINGS` (`front-wings.ts`), `REAR`, `SUSP`, `PIPE`, `CHARGE` (`shape.ts`); the shader picks and warps them from `CarState.fit` (`kitCode`, `KIT_BITS` bits a slot). The baked ambient shade goes by vertex number, so after a change of shape bake it again: `npx tsx src/render/car/bake.ts > /tmp/ao.ts && cp /tmp/ao.ts src/render/car/ao-data.ts`, and put the new numbers in `tests/car-model.test.ts`. Look at it in `dev/car.html?view=front&fit=000000`.
- **The close-up car** (`src/render/car/hero/`, `showroom-car.ts`): next section.
- `src/input/bindings.ts` owns the driving layouts in `flash-one/keys`. Use the same bindings in prompts and input. `moveKey` puts a job on another key and swaps when that one is taken; P1 and P2 share one board. Menu navigation is independent.
- **After the line** (`src/game/finale.ts`, one clock in real seconds): the race runs on at `rate`, `OrbitView` lets the car slide into the left half, the medal (`src/render/trophy`, a real object drawn as an overlay) strikes, then the UI is told one `Beat` after another (`finaleBeat`) and only shows it. A new license medal adds `card` and `stamp`: the 3D medal hands over to a drawn one that flies into its slot (`stamping` in `src/ui/license.ts`). A press skips to the end; the state is the same either way.
- **Pages that are a picture** (`src/ui/scenes.ts`): missions and lessons. The pictures come from the game: `npx vite --port 5200` and `node tools/stills.cjs [id,id] [--draft]`; the scenes are data in `tools/stills.scenes.cjs`. Take a new one when a mission, a circuit or the car changes.
- **Choosing a circuit** (`src/ui/circuits.ts`, `src/data/venues.ts`): one page for every mode (`gpCircuits`, `timeTrialCircuits`, `duelCircuits` in `menus.ts`, `practiceCircuits` in `lessons.ts`), between the start screen and the set-up; the circuit row of a set-up page leads back to it. It lists `CIRCUITS` under two headings, surveyed ones as real, the others as original. **To add a circuit** put it into `CIRCUITS`; it has its card at once. Then make the card good:
  1. `src/data/venues.ts`: one short `line` about what is special there, and `source` if its survey has to be named. Without it the page says something general.
  2. The picture: add `at-<id>` to `tools/stills.scenes.cjs` and run `node tools/stills.cjs at-<id>` (try with `--draft --out /tmp/x` first). Both sizes go to `public/stills`; the calendar of the season uses them too. The car belongs right of the middle, the left third lies under text. Without a picture the page shows the outline in the colours of the circuit's theme.
  3. The outline: `npx tsx src/ui/gen/make-maps.ts > /tmp/m && mv /tmp/m src/ui/gen/maps.ts`. Without it the page builds the whole track when one stays on the card, which takes about half a second. `tests/venues.test.ts` asks for it.

  Look at it in `dev/ui.html?screen=circuits&m=gp|tt|duel|practice&c=<id>&new=2`. After any change run `node tools/picker.cjs`: all four modes with keys, mouse and gamepad, eight window sizes, circuits without text, picture or map.
- **Racing license** (`src/ui/license.ts`): painted on a canvas (`front`, `back`, `foil`), leans in CSS 3D. Light only moves by transform, nothing is painted per frame; the `low` tier has no foil. The class (`GRADES`, `gradeOf` in `career.ts`) follows from the medals. The driver's photo is the garage's own car without the car (`Showroom.portrait`).

## Seasons, long races and saves
- **The story** (`src/game/saga.ts`): one plain document from 2027 on. `phase` goes `race` → `gala` → `sign` → next year. Everything that moves (teams, offers, rivals) follows from the results and one seed. It knows nothing about screens: `src/ui/story.ts` turns it into words, `src/ui/season.ts` into pages. Coming in is always the same layout (`front`: year, figures, rival, what is next, calendar), whether the year is about to begin (`openingPage`) or on (`hubPage`); the settings of a race are one step further in (`racePage`). The start screen (`src/ui/home.ts`) knows nothing about the season but its tile. `src/data/calendar.ts` makes the year's tour: all circuits up to eight, from nine on eight to ten of them with one or two changes a year. **A new circuit needs nothing but its place in `CIRCUITS`** (and `tools/fit.ts`).
- **Balance**: other teams develop along `levelOf(year)` and make up 60 % of any lead in parts bit by bit (`chase`). A Grand Prix alone uses the teams of the story's year (`guests`).
- **Lengths** (`src/data/lengths.ts`): full = the real 305 km rule, half, light = 3 or 5 laps. Pay follows the minutes on the road.
- **Tyres over a distance** (`tyresFor` in `src/sim/setup.ts`): softs with four stops, mediums with three, hards with two cost the same within a few seconds on every circuit, so the pit walls disagree. `npx tsx tools/long.ts --c hanbit --len full --human s --cars` drives a whole race without a screen and prints what goes on in it.
- **Leaving a race** (`src/sim/snapshot.ts`, `src/game/keep.ts`): the whole session is one JSON snapshot, taken every 20 s and on leaving. What a new field of `CarState` or of the session needs is covered by `tests/snapshot.test.ts`: it runs a race on from a snapshot and compares it with the original.
- **Saves**: [SAVES.md](SAVES.md). Only `src/game/docs.ts` touches storage; that is where a server goes in later.

## Loading film (`src/film`)
While a race is built, our own car leaves the garage of its team. It is dark; the starter turns, the engine catches with a flame, the lamps come on row by row, the crew steps back, the shutter goes up, and the car is out sideways on smoking tyres, down the pit lane of the chosen circuit in the chosen weather. The picture is finished from the first frame on: dark is how the hall is lit, not a picture that is still being made. In a duel the second player's car stands in the other bay and follows; otherwise that is the team mate's.
- **It must cost the loading nothing.** It runs in a worker (`worker.ts`) on an `OffscreenCanvas` with a few hundred lines of WebGL2 of its own (`film.ts`, `shaders.ts`), no three.js. `Game.warmFilm` has the set built while the player is still in the menus. At most one frame is on its way to the GPU. During playback repeated late fences first switch off the mirror, sun shadows and MSAA at 70% width. Continued pressure cuts smoke, rain, bloom passes and speed blur at 50%, then drops to 37.5%. Only at that floor can a slow frame earn a short pause, excluded from the next measurement. `judge()` times a frame beforehand: a slow machine gets the film without the mirror in the floor and at half the pixels, and where that still takes more than 40 ms there is none, the poster (`Loading` in `flow.ts`) stays. The same without `OffscreenCanvas`, with reduced motion, and for a plain restart of the same race. Compare load times with `?film=0`, force it with `?film=1`. Nothing in the worker may read back from the graphics card: that waits for the menu's picture (which is why the page paints the tyres, `tyre.ts`).
- **The story** is `plot.ts`, free of pictures. `Route` is the way of the car by metres driven: out of the bay, round into the lane, down `pitRoad` and back on the lap. `Route.at` is the line (cameras go by it), `Route.car` the car on it with its tail out (`slip`) and the wheels against it. `Plot` decides when the engine is fired, when the shutter opens, when the car is let go and which camera is on; `Cues` are its times for picture, sound and people, `lamps`, `gapOf`, `spinning` and `engine` what follows from them. The order never changes and the lamps only ever get brighter, nothing flashes. `stand()` places the cameras of the broadcast. Loading may take two seconds or a minute, so the wait in the garage is the part that stretches: the cameras of the broadcast change, the engine is blipped, the crew works, and whoever waits long sees the shutter go up from outside. The car is let go when what is left is about as long as the way out; `left` starts from how long the last loading took on this machine (local save `loading`) and goes over to what the progress shows. If loading ends early the remaining cues run faster and the game stays in loading until the rear settles after the skid. If loading takes longer than the kilometre that is built, the car runs its last part again, with a cut to the front.
- `garage.ts` builds the hall in the garage's own space (`HALL`: y up, z out of the door) and paints everything printed in it on one sheet; `cast.ts` has the people, one method per job. Their bodies are `personMesh` / `Poser` in `src/render/car/person.ts`, the same as the pit crew's in the race. `src/render/scenery/pitLook.ts` holds the looks of the pit building for both.
- `build.ts` makes 1.5 km of set from the same `Track`, `PALETTES` and theme as the race; the car is `buildBody` / `buildWheel` / `paintTeam` with the player's `look` and fitted parts; sky, sun and grade come from `LOOKS` and `FILMIC_GLSL`. Change one of those and the film follows. **A new circuit needs nothing here**, but `tests/film.test.ts` drives it: on tarmac that is there, past walls, trees and people.
- Light in the hall is worked out from its shape in the shader (`hallLight`, `hallEnv`, `sunAt`), no maps are drawn; `uBank` says how bright each row of lamps is, `uGap` how far each shutter is open. Lamps are divided by the exposure, so the hall is equally bright by day and night. The floor mirrors a second picture drawn from below it. The black lines of the tyres are one small picture painted at the start (`rubberMap`) that knows after how many metres each spot turns black; smoke, or spray in the rain, is a handful of sprites (14 in economy mode, otherwise 24 on `low` or 40).
- **Skipping** becomes available only once race preparation and its timing sample are complete. `Film.finish` then shows “눌러서 넘기기” and consumes a fresh pointer or key press. The worker signals `out` with the chase shot after the exit frame clears its fence. Either path releases the ready race, as do context loss and a silent worker.
- **Hand-over**: it starts at the garage's last `Shot`. Behind the car (`launch`, `trail`) `film.shot` goes to `IntroCamera` (or `CamBlend` when driving starts at once), so the car stays where it is while the film dissolves; from a camera of the broadcast it is a plain dissolve. Then worker, context and set are gone.
- **Sound**: `film.onSound` reports the `Cues`, `src/audio/garage.ts` plays them with the race's own engine loops, tyre squeal and knocks (engine by the volume for engines, the rest by that for effects); `engine()` in `plot.ts` is the one curve of revs for picture and sound.
- `dev/film.html?c=hanbit&t=mirae,kestrel&r=1` steps through it by hand: `go(seconds, progress)`, `look(view, seconds, secondsOut, secondsOfDoor)`.
- **Hangul** stands only on what belongs to the Korean team (`isKorean`, `boardNote`, `wallLine` in `data/teams.ts`): its garage, boards and car. The same rule holds in the race; boards, signs and road lettering are in Hangul only on circuits with `korean` in `circuits.ts`, elsewhere the brands sign with their Latin name (`abroad` in `atlas.ts`). `tests/signs.test.ts` reads them all.

## Driving school (`src/sim/school.ts`, `src/sim/rewind.ts`)
- `GameMode` `school` = one lesson, `practice` = alone with rewind. `isRace(mode)` tells them (and the time trial) from races; use it instead of comparing with `'timetrial'`.
- Both plug into the session as a `Tutor` (`RaceSession.tutor`): it may take the wheel (`drives`/`drive`) and is called after every step (`after`).
- `LESSONS` is data. `planOf()` lets the instructor (a bot in the same car on the same road) drive the stretch: his `Trace` is the yardstick for medals, advice, the road marks (`src/render/marks.ts`), the ghost and the chart in the verdict. Change a lesson and all of these follow.
- **Demonstration**: `LessonRun.demo()` has the instructor drive the lesson in the pupil's car (`teach`), `act` says what he is doing and how close the moment is that matters. `DemoFilm` (`src/game/demo.ts`) holds the cuts per lesson and slows the world down there; `Game.showDemo` / `takeWheel` go in and out without loading anything. The page is `src/ui/demo.ts`.
- `grade()` writes the verdict: what cost most first, always in metres, seconds or km/h, and something that went right if anything did.
- Check difficulty with `npx tsx tools/school.ts [lesson]`: simulated students with human reaction times on keys. Gold must be possible, a beginner should get something on most lessons.
- Screens: `src/ui/lessons.ts` (`dev/ui.html?screen=school|practice|lesson&l=brake&at=roll|drive|done`). In the real game: `?auto=school&l=brake&bot=0.95`. Best results are in localStorage `flash-one/school`.

## The flying start (`src/sim/flying.ts`)
- Time attack and free practice begin on the move. `flyingStart` reads the place off the road: up to 330 m before the line, on the racing line and along it, where a car that nobody steers rolls over the line on asphalt, as fast as a lap comes through there in this weather. Nothing is written down per circuit. Where the line lies in a bend it takes the nearest piece of road before it that leaves time to take the wheel. `tests/start.test.ts` tries every circuit and moves the line all the way round each of them.
