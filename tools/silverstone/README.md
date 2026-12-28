# Larkstone: the real lap of Silverstone out of open data

The circuit `silverstone` (in the game: LARKSTONE / 라크스톤) is measured, not drawn, in the way of `tools/spa`. `build.py` turns the sources below into
`src/track/silverstone.data.ts`; `line.ts` drives the game's own car round it until it has found the quickest line (`src/track/silverstone.line.ts`). What no survey
knows (corner spans, kerbs, painted run-off, sectors, open-wing zones) is set by hand in `src/track/silverstone.ts`. Everything that stands round the road is in
`src/render/scenery/silverstone.ts`.

## Sources and licences

| What | Source | Licence |
|---|---|---|
| Centre line, track widths | [TUMFTM racetrack-database](https://github.com/TUMFTM/racetrack-database/tree/e59595d1f3573b30d1ded6a08984935b957688e0), Technical University of Munich | LGPL-3.0 |
| Position of the lap on the map | [bacinger/f1-circuits](https://github.com/bacinger/f1-circuits/tree/fda4a2f74728fa033c81ba8d3b628966a4a095d2), © 2019–2025 Tomislav Bacinger | [MIT](Bacinger.txt) |
| Height of the ground (laser scan, 2 m) and the hills on the skyline | [Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/). © Environment Agency copyright and/or database right 2015. All rights reserved | [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/) |
| Height of the trees | [Global Canopy Height](https://registry.opendata.aws/dataforgood-fb-forests/), Meta and World Resources Institute (Tolan et al. 2024) | CC BY 4.0 |
| Buildings, stands, roads, pit lane, car parks, woods | [Overture Maps](https://overturemaps.org) 2026-12-16.0, made from [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) | ODbL 1.0 |
| Evergreen or bare trees, crop or stubble | Contains modified Copernicus Sentinel data 2024-2025 | free, with credit |
| Real lap, for comparison only | [TracingInsights 2024 British Grand Prix, qualifying](https://github.com/TracingInsights/2024/tree/e91d4ebe764778e58b5f58ee0bc77c5281814673/British%20Grand%20Prix/Qualifying/RUS), © 2024 TracingInsights-Archive, lap 25 | [MIT](TracingInsights.txt) as published there |

All of it was changed: cut out, resampled, simplified, rounded and in places corrected. `src/track/silverstone.data.ts` is a database derived from OpenStreetMap and is
therefore offered under the [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). No photograph and no telemetry is in the game.
Name, boards, advertising and buildings' looks are made up: the game has nothing to do with the real circuit, its owner, or Formula 1, and shows no real logo.
The credits for players are in `public/credits.html`.

## Making it again

```bash
python3 -m venv venv && venv/bin/pip install numpy scipy shapely duckdb rasterio pyarrow pillow
mkdir -p data && cd data
curl -fSLO https://raw.githubusercontent.com/TUMFTM/racetrack-database/e59595d1f3573b30d1ded6a08984935b957688e0/tracks/Silverstone.csv
curl -fSLO https://raw.githubusercontent.com/bacinger/f1-circuits/fda4a2f74728fa033c81ba8d3b628966a4a095d2/circuits/gb-1948.geojson
curl -fSLO https://raw.githubusercontent.com/TracingInsights/2024/e91d4ebe764778e58b5f58ee0bc77c5281814673/British%20Grand%20Prix/Qualifying/RUS/25_tel.json
cd ..
venv/bin/python tools/silverstone/overture.py data                                    # buildings, roads, land
venv/bin/python tools/silverstone/dem.py data/dtm15.npz 15 -1.034 52.056 -0.998 52.087   # the ground, fine …
venv/bin/python tools/silverstone/dem.py data/far.npz 12 -1.20 51.97 -0.84 52.18         # … and coarse to the skyline
venv/bin/python tools/silverstone/chm.py data/chm.npz                                  # trees
venv/bin/python tools/silverstone/sentinel.py data/s2.npz                              # satellite views
venv/bin/python tools/silverstone/build.py data src/track/silverstone.data.ts          # everything into one file
npx tsx tools/silverstone/line.ts                                                      # the racing line; again after changing widths, kerbs or the car
npx tsx src/ui/gen/make-maps.ts > maps.tmp && mv maps.tmp src/ui/gen/maps.ts
npx tsx tools/silverstone/drive.ts data/25_tel.json                                    # the table below
npx tsx tools/silverstone/pits.ts --laps 3,26 --n 2                                    # every pit stop, from the turn-in to the merge
```

For the parts' tuning run `tools/fit.ts` and keep only the `silverstone` row of `src/data/gen/fit.ts`, so that the other circuits stay as they are.

## The way into the pits

It leaves the lap before the last chicane, runs behind it on its own tarmac and joins the pit lane under the tip of the long building: it is not beside the road, so it is a
road of its own (`Survey.entry`, `Track.cut`, see `docs/ARCHITECTURE.md`). Taken without stopping it is a short cut and costs five seconds. In the wet the car that drives itself through
brakes much earlier for the tight bend at its end (`alongPitRoad` in `src/sim/session.ts`).

## Beside the real lap

Game: dry time trial, soft tyres, the AI driver at full skill, second flying lap, both wings-open zones used; no wheel in the gravel. Real: Russell's pole lap of the 2024 British Grand Prix.
Speeds in km/h, over the same stretches of road. The lap from the game's start line; the clocks at the real circuit stand 134 m before it, the official time is 1:25.819.

| Place | | Game | F1 2024 | |
|---|---|---:|---:|---:|
| into 1 | fastest | 298 | 303 | −2 % |
| 1 Abbey | slowest | 265 | 299 | −11 % |
| 2 Farm | slowest | 285 | 298 | −4 % |
| 3 Village | slowest | 107 | 116 | −8 % |
| 4 Loop | slowest | 74 | 90 | −18 % |
| 5 Aintree | slowest | 183 | 187 | −2 % |
| Wellington straight | fastest | 324 | 315 | +3 % |
| 6 Brooklands | slowest | 134 | 172 | −22 % |
| 7 Luffield | slowest | 103 | 116 | −11 % |
| 8 Woodcote | slowest | 250 | 248 | +1 % |
| into 9 | fastest | 305 | 310 | −2 % |
| 9 Copse | slowest | 293 | 294 | 0 % |
| 10 Maggotts | slowest | 308 | 307 | 0 % |
| 11 Becketts 1 | slowest | 266 | 298 | −11 % |
| 12 Becketts 2 | slowest | 268 | 265 | +1 % |
| 13 Becketts 3 | slowest | 183 | 223 | −18 % |
| 14 Chapel | slowest | 229 | 244 | −6 % |
| Hangar straight | fastest | 330 | 325 | +1 % |
| 15 Stowe | slowest | 193 | 240 | −20 % |
| 16 Vale | slowest | 101 | 107 | −5 % |
| 17-18 Club | slowest | 123 | 123 | 0 % |
| start to sector 2 | seconds | 27.59 | 26.42 | +1.2 s |
| sector 2 | seconds | 36.72 | 34.40 | +2.3 s |
| sector 3 to the start | seconds | 26.54 | 25.05 | +1.5 s |
| Lap | | 1:30.850 | 1:25.819 | +5.0 s |

The straights, Copse, Maggotts and the slowest corners are within a few per cent. The game's car has less grip than a real one between about 130 and 260 km/h, on every circuit, and that
is where the five seconds go: Brooklands, Stowe and the end of Becketts. The road was not bent to hide it.

Measured road: 5,891 m, 11 to 18 m wide, 12.7 m between its lowest and highest point.
