# Close-up car

## Why
The car fills the screen in the menus, the garage and the loading film. There it looked like a toy: smooth faces, no joints, nothing inside. It should hold up next to a current racing game. Soon a garage screen will take it apart piece by piece, and the front wings grow from 5 to 20.

## Goals
- Carbon weave, panel gaps, screws, the inside of the intakes, suspension, brakes and tyre flanks that bear a close look; light scratches and dust.
- Front wing, nose, engine cover, sidepods, floor, rear wing, suspension and wheels come off; engine, battery and radiators are there when they do.
- A front wing is one entry in a table.

## Limits
- Same size, same driving. Liveries, garage parts, damage, cockpit and wheel work as before.
- Twenty cars on an iPad without stutter, and not by making the close-up worse.
- No real brands; Hangul on the Korean team only.
- Not now: the screen that takes the car apart, the home screen and its camera, the loading film.

## Approaches
1. **More detail in the one race model.** Simple, but all twenty cars pay for it, and one mesh cannot come apart.
2. **A second model for close-ups, from the same skins** (chosen). Costs a second set of builders. The race stays as light as it was, parts are meshes of their own, and both follow the same tables, so size and shape cannot drift apart.
3. **A model made in a 3D program.** The most freedom by hand, but ten liveries, 30 parts and damage would all have to be fitted to it again, and it has to be downloaded.

## How
- `hero/` builds about 20 assemblies in car space; `ASSEMBLIES` names each one, its slots and the way it comes off.
- Building runs in a worker; a change of parts makes only what it touches.
- Fine detail is worked out in the shader and fades before it gets smaller than a pixel.
- The race model keeps its vertices: its baked light goes by their order.

## Left for later
Loading film: put `ShowroomCar`'s parts in place of the race model. Take-apart screen: move the assemblies along their `pull`.
