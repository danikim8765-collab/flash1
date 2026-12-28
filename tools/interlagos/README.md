# Lagos Altos · 라고스 알토스

The 4,309 m anticlockwise São Paulo GP circuit. The names in the game are fictional. No affiliation with the venue or championship is implied.

## Inputs and licences

* [TUMFTM racetrack-database, SaoPaulo.csv](https://github.com/TUMFTM/racetrack-database/blob/e59595d1f3573b30d1ded6a08984935b957688e0/tracks/SaoPaulo.csv), Technical University of Munich, [LGPL-3.0](LGPL.txt). Centre and both widths modified and resampled. Credit to [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) for the underlying map. The derived map database in src/track/interlagos.data.ts is available under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
* [São Paulo Grand Prix 2024](https://github.com/TracingInsights/2024/tree/e91d4ebe764778e58b5f58ee0bc77c5281814673/S%C3%A3o%20Paulo%20Grand%20Prix), © 2024 TracingInsights-Archive, [MIT](TracingInsights.txt) as published there. Sprint Qualifying PIA laps 6, 9, 12 and 15 supply relative heights. PIA lap 16 and Qualifying NOR laps 26 and 27 were used to check pit access. No raw telemetry is shipped.

## From the survey to the game

The grid lies 60 m after the timing line (71 × 4,309 m less 305,879 m). All game timing is at the grid. Recentring between the edges, smoothing and reparameterising the closed spline gives 4,289.4 m before normalisation. Keep the local widths (9.1–17.7 m) independent of that scale. These are estimates from the database, not a survey of the latest white lines. Register all four flying laps in the same rigid frame and smooth the vertical samples in distance with a 26 m Gaussian. The resulting range is 42.8 m. Crossfall is unknown and set to zero.

The pit offsets in build.py use metres from timing. In the in-lap trace the driver moves left near −350 m, reaches about 32 m left at −220 m and runs about 19 m left past the garages. The out-lap stays on the left, well inside T1, passes roughly 42 m left of T2 and converges after T3. At the nine check stations the game route is 1.1–6.2 m closer to the track than the registered trace, with the largest difference at the entry bend. The game keeps the entire route on one continuous paved cross section. The bends are softened to fit the wall clearance and avoid intersecting normals on the inside of T1. The pit follows the road height because the pit telemetry holds a constant altitude. Boxes, walls, run-off, kerb spans, widths, colours and allowances, sectors and DRS points are estimates. The shape and racing traces guide kerb placement.

## Rebuild from the repository root

Python requires NumPy and SciPy. The line search starts from the game's solver and uses the same 120,000 trials as Larkstone. After rounding to centimetres, ease the offsets at T6 and T12 for manual shifting and keyboard control. Keep only the interlagos row when refreshing the parts table. Generate the outline with `node --import tsx src/ui/gen/make-maps.ts` and retain only the interlagos entry from the output.

```bash
mkdir -p data
curl -fsSL https://raw.githubusercontent.com/TUMFTM/racetrack-database/e59595d1f3573b30d1ded6a08984935b957688e0/tracks/SaoPaulo.csv -o data/SaoPaulo.csv
base=https://raw.githubusercontent.com/TracingInsights/2024/e91d4ebe764778e58b5f58ee0bc77c5281814673/S%C3%A3o%20Paulo%20Grand%20Prix
for lap in 6 9 12 15; do
  curl -fsSL "$base/Sprint%20Qualifying/PIA/${lap}_tel.json" -o "data/dry$lap"
done
for lap in 26 27; do
  curl -fsSL "$base/Qualifying/NOR/${lap}_tel.json" -o "data/${lap}_tel"
done
python3 tools/interlagos/build.py data src/track/interlagos.data.ts --check-pit
node --import tsx tools/interlagos/line.ts
node --import tsx tools/hills.ts interlagos 100
npx vitest run tests/interlagos.test.ts
```

The stop tests roll all 20 cars into the final climb, call the whole field on the same tick and run until every car has merged in 3- and 71-lap GP configurations. This exercises both limits and double stacking without waiting for a whole championship race.

## Scenery and visual references

The game uses its own meshes, textures, crowds and fictional advertising. These photos were consulted visually only. Their original copyright and redistribution terms could not be verified. No photos, copied logos, phototextures or traced assets are distributed.

* [Start straight and canopy](https://github.com/kaleenaso/thef1times/blob/HEAD/images/brazil-sprint.jpeg) and [view down the straight](https://github.com/dunkexpial/site-formula1/blob/HEAD/images/circuits/interlagos.jpg) guided the scalloped white roof, green barriers and high wire fencing. Looking forward, the long stand is on the right, opposite the garages.
* [Cars through the S](https://github.com/felipehansell/f1worldchallenge/blob/HEAD/imagens/circuitos/brazil.jpg) guided the covered stands beyond the corner, plus the sight line past the green and yellow kerbs.

No local DEM, Overture building footprints, direct OSM site extract or verified shoreline survey was available. The surrounding terrain, lake, neighbourhoods, skyline, grandstand dimensions, planting and weather are artistic estimates. Do not use the generated terrain for geographical measurements. The lower course elevations come from the telemetry above. The terrain blends those elevations into a recessed infield and a rolling outer rim. The water shader is clipped to the inlet behind the back straight. The two stone shoulders are visual treatments outside the painted aprons. The simulation's surface and pit data have not changed in the scenery pass.

The Paulista look uses the same directional cloud front for the sky and reflection probe. The race renderer supplies the wet mirror, grading, bloom and light shafts according to quality settings. The low tier retains instanced building facades and tree impostors and reduces distant homes, audience density and small details. Terrain triangles at that tier can span 48 m. Tree roots use the displayed triangle height so the source elevation grid does not leave them suspended above a coarse hillside.

## Visual checks

Open `/dev/scenery.html?engine=1&q=medium&c=interlagos` at 832 × 468, then run `shot('210,0,12,20,-10')` in the console. Use the same four camera arguments for all three circuits. They compare rendering at equal lap distances, not identical corners. For a wet view use `&q=high&wet=0.67` in place of `&q=medium` and `shot('-72,0,1.7')`.

![In-game views at four distances on Larkstone, Suzune and Lagos Altos](comparison.webp)

![Bowl, paddock, lake, gravel and wet-weather checks in Lagos Altos](views.webp)

The initial pass hid the lower S behind trees and repeated similar tower silhouettes. Opening that view, staggering the blocks and splitting each crown across separate branches improved readability on the approach and the climb. A further pass checked tree placement on the hillside, the gravel at 1,245 m and the lake from above.

Low-tier measurements in headless Chromium with SwiftShader. Each cell gives total draw calls / triangles for the rendered frame, including the track, without cars. These measure scene complexity, not frame rate on laptop hardware.

| Camera | Larkstone | Suzune | Lagos Altos |
| --- | ---: | ---: | ---: |
| `-85,0,2.5` | 78 / 137,691 | 50 / 108,094 | 41 / 78,622 |
| `210,0,12,20,-10` | 67 / 122,251 | 32 / 63,504 | 34 / 58,036 |
| `1550,0,2.5` | 46 / 89,114 | 79 / 132,040 | 65 / 101,602 |
| `3240,0,5` | 87 / 134,724 | 41 / 64,065 | 40 / 55,004 |
