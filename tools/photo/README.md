# Photographs for the scenery

Trees, grass, gravel, sand, clouds and walls of every circuit are made from public-domain photographs (CC0) of [Poly Haven](https://polyhaven.com/license). Only pictures were taken, no 3D
models: every shape in the game is its own. The people in the stands are not photographs either, they are figures rendered by `crowd.py`.

The finished pictures are in `src/render/photo/*.webp` (about 2.7 MB in all; a circuit loads only the ones it shows, 0.9 to 1.3 MB). The game reads them through `src/render/photo.ts`.
Who took them is listed for players in `public/credits.html`; `fetch.py` has the list with what each one is used for.

## Making them again

```bash
python3 -m venv venv && venv/bin/pip install numpy scipy pillow opencv-python-headless
venv/bin/python tools/photo/fetch.py data                          # about 120 MB, from api.polyhaven.com and dl.polyhaven.org
venv/bin/python tools/photo/tiles.py data                          # leaves laid together to sprays, bark that closes round a trunk, grass
venv/bin/python tools/photo/pack.py data src/render/photo          # ... as webp
venv/bin/python tools/photo/ground.py data src/render/photo        # grass, gravel, sand; brick, concrete, sheet metal
venv/bin/python tools/photo/sky.py data src/render/photo           # clouds
venv/bin/python tools/photo/crowd.py src/render/photo              # spectators, needs no photographs, about 30 s
```

## How a picture becomes a surface

- **Sprays** (`oak-a`, `fir-b` ...): `foliage.ts` lays five of them, three barks and the grass of a theme into one atlas and hangs them on its own trunks and limbs. Far trees are cards painted from the near ones, so the two look alike.
- **Ground and walls** (`ground`, `walls`): three grey pictures per material, below each other: lightness (half = mean), warmth or roughness, height. The colour stays the circuit's own (`racePalette`, paint).
- **Clouds** (`sky-fair`, `sky-broken`): light on the cloud, then how dense it is. Sky colour, sun and weather stay those of `looks.ts`; the sun of the photograph is turned to where the sun of the circuit stands.
- **Spectators** (`crowd`, `crowd-dye`): white shirts, and where to dye them. `crowd.ts` gives them the colours of the teams and of the country.

## Looking at the result

`dev/plants.html?t=ardennes&q=medium` shows every plant of a theme near and far, `&atlas=1` its atlas. `node tools/scenery-check.cjs <dir>` photographs all circuits from fixed places and writes
what each costs, so that a change can be put beside what was there before.
