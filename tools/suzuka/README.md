# Suzune: the real lap of Suzuka out of open data

The circuit `suzuka` (in the game: SUZUNE / 스즈네) is measured, not drawn, in the way of `tools/spa` and `tools/silverstone`. `build.py` turns the sources below into
`src/track/suzuka.data.ts`; `line.ts` drives the game's own car round it until it has found the quickest line (`src/track/suzuka.line.ts`). What no survey knows is set by hand:
corner spans, kerbs, painted run-off, sectors and open-wing zones in `src/track/suzuka.ts`, the pits, the bridge and missing rails in `hand.py`. Everything that stands round the road
is in `src/render/scenery/suzune.ts` (stands, pits, bridge) and `suzuneLand.ts` (fair, village, woods).

## Sources and licences

| What | Source | Licence |
|---|---|---|
| Centre line, track widths | [TUMFTM racetrack-database](https://github.com/TUMFTM/racetrack-database/tree/e59595d1f3573b30d1ded6a08984935b957688e0), Technical University of Munich | LGPL-3.0 |
| Position of the lap on the map | [bacinger/f1-circuits](https://github.com/bacinger/f1-circuits/tree/fda4a2f74728fa033c81ba8d3b628966a4a095d2), © 2019–2025 Tomislav Bacinger | [MIT](Bacinger.txt) |
| Height of the ground (laser scan) | Digital elevation model of the Geospatial Information Authority of Japan (国土地理院), as tiled by [© Mapterhorn](https://mapterhorn.com/attribution), taken from its open copy at Source Cooperative | GSI terms of use (credit), see the attribution page |
| Hills on the skyline | [Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/) | free, with credit |
| Height of the trees | [Global Canopy Height](https://registry.opendata.aws/dataforgood-fb-forests/), Meta and World Resources Institute (Tolan et al. 2024) | CC BY 4.0 |
| Buildings, stands, roads, car parks, ponds, woods | [Overture Maps](https://overturemaps.org) 2026-12-16.0, made from [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) | ODbL 1.0 |
| Extent of the woods, evergreen or bare trees, bare ground | Contains modified Copernicus Sentinel data 2024-2025 | free, with credit |
| Height of the road on the bridge, way through the pits, the real lap to compare with | [TracingInsights 2024 Japanese Grand Prix, qualifying](https://github.com/TracingInsights/2024/tree/e91d4ebe764778e58b5f58ee0bc77c5281814673/Japanese%20Grand%20Prix/Qualifying/VER), © 2024 TracingInsights-Archive | [MIT](TracingInsights.txt) as published there |

All of it was changed: cut out, resampled, simplified, rounded and in places corrected. `src/track/suzuka.data.ts` is a database derived from OpenStreetMap and is therefore offered
under the [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Name, boards, advertising and buildings' looks are made up: the game has nothing to do with the real circuit, its
owner, its amusement park, or Formula 1, and shows no real logo. The credits for players are in `public/credits.html`.

To see what the place looks like, 117 freely licensed photographs out of [Google Landmarks v2](https://github.com/cvdfoundation/google-landmark) and
[Open Images](https://storage.googleapis.com/openimages/web/index.html) were looked at. None of them is in the game or in this repository.

## Making it again

```bash
python3 -m venv venv && venv/bin/pip install numpy scipy shapely duckdb rasterio pyarrow pillow pmtiles
mkdir -p data && cd data
curl -fSLO https://raw.githubusercontent.com/TUMFTM/racetrack-database/e59595d1f3573b30d1ded6a08984935b957688e0/tracks/Suzuka.csv
curl -fSLO https://raw.githubusercontent.com/bacinger/f1-circuits/fda4a2f74728fa033c81ba8d3b628966a4a095d2/circuits/jp-1962.geojson
for l in $(seq 1 12); do curl -fSL -o VER_$l.json "https://raw.githubusercontent.com/TracingInsights/2024/e91d4ebe764778e58b5f58ee0bc77c5281814673/Japanese%20Grand%20Prix/Qualifying/VER/${l}_tel.json"; done
cd ..
venv/bin/python tools/suzuka/overture.py data                                          # buildings, roads, land
venv/bin/python tools/suzuka/ground.py data/dtm16.npz 16                               # the ground, laser scan …
venv/bin/python tools/silverstone/dem.py data/far.npz 12 136.30 34.68 136.76 35.00      # … and coarse to the skyline
venv/bin/python tools/suzuka/chm.py data/chm.npz                                       # trees
venv/bin/python tools/suzuka/sentinel.py data/s2.npz                                   # satellite views
venv/bin/python tools/suzuka/build.py data src/track/suzuka.data.ts                    # everything into one file
npx tsx tools/suzuka/line.ts                                                           # the racing line; again after changing widths, kerbs or the car
npx tsx src/ui/gen/make-maps.ts > maps.tmp && mv maps.tmp src/ui/gen/maps.ts
npx tsx tools/silverstone/drive.ts data/VER_11.json --c suzuka                         # the table below
npx tsx tools/silverstone/pits.ts --c suzuka --laps 3,26 --n 2                         # every pit stop, from the turn-in to the merge
```

For the parts' tuning run `tools/fit.ts` and keep only the `suzuka` row of `src/data/gen/fit.ts`, so that the other circuits stay as they are.

## The crossing

The laser saw the ground, so it knows the road below but not the one on the bridge. That one comes from the height in the position traces of four timed laps, laid on the laser's heights
everywhere else. The bridge lies 4,607 m after the start line, 6.1 m above the road at 2,228 m, and they cross at 61°. How the game keeps the two roads apart is in `docs/ARCHITECTURE.md`,
"A lap that runs over itself".

## Beside the real lap

Game: dry time trial, soft tyres, the AI driver at full skill, second flying lap, the open-wing zone used; no wheel off the road. Real: Verstappen's pole lap of the 2024 Japanese Grand Prix.
Speeds in km/h, over the same stretches of road. The lap from the game's start line; the clocks at the real circuit stand 320 m before it, the official time is 1:28.197.

| Place | | Game | F1 2024 | |
|---|---|---:|---:|---:|
| into 1 | fastest | 332 | 324 | +2 % |
| 1 | slowest | 214 | 280 | −23 % |
| 2 | slowest | 144 | 172 | −16 % |
| 3 S curves | slowest | 241 | 250 | −3 % |
| 4 | slowest | 185 | 229 | −19 % |
| 5 | slowest | 214 | 223 | −4 % |
| 6 | slowest | 159 | 189 | −16 % |
| 7 Dunlop | slowest | 215 | 230 | −7 % |
| into 8 | fastest | 294 | 292 | +1 % |
| 8 Degner 1 | slowest | 219 | 267 | −18 % |
| 9 Degner 2 | slowest | 122 | 139 | −12 % |
| under the bridge, into 11 | fastest | 272 | 266 | +2 % |
| 11 Hairpin | slowest | 65 | 74 | −12 % |
| into 13 | fastest | 303 | 296 | +2 % |
| 13 Spoon 1 | slowest | 200 | 232 | −14 % |
| 14 Spoon 2 | slowest | 148 | 168 | −12 % |
| Back straight, over the bridge | fastest | 310 | 304 | +2 % |
| 15 130R | slowest | 303 | 297 | +2 % |
| into 16 | fastest | 308 | 300 | +3 % |
| 16–17 Chicane | slowest | 97 | 89 | +8 % |
| 18 | slowest | 139 | 133 | +4 % |
| **To the end of sector 1** | s | 29.25 | 27.34 | |
| **Sector 2** | s | 41.06 | 39.79 | |
| **Sector 3, to the start line** | s | 21.02 | 21.06 | |
| **Lap** | s | 91.32 | 88.20 | +4 % |

As at Silverstone, the medium corners are slower than in reality; the straights, 130R and the last sector are close.
