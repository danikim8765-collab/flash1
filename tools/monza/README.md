# Querceto · 퀘르체토

Monza GP layout, 5,793 m. The road builder and line optimiser follow tools/spa.
The game uses Valfagne's survey decoder, road, kerbs, light, pit, stand and foliage renderers.
Only the deciduous tree mix, clearings, placements and north banking are specific to the park.
Names and boards are fictional. No sponsorship or affiliation is implied.

## Inputs and redistribution

* [TUMFTM racetrack-database](https://github.com/TUMFTM/racetrack-database/tree/e59595d1f3573b30d1ded6a08984935b957688e0), Technical University of Munich, [LGPL-3.0](https://github.com/TUMFTM/racetrack-database/blob/master/LICENSE). Modified Monza.csv centre and width samples. Original GPS line © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The derived map database is offered under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
* [f1-circuits](https://github.com/bacinger/f1-circuits/tree/fda4a2f74728fa033c81ba8d3b628966a4a095d2), © 2019–2025 Tomislav Bacinger, [MIT](Bacinger.txt). Geographic registration and official lap length.
* [2024 Italian GP qualifying](https://github.com/TracingInsights/2024/tree/e91d4ebe764778e58b5f58ee0bc77c5281814673/Italian%20Grand%20Prix/Qualifying/NOR), © 2024 TracingInsights-Archive, [MIT](TracingInsights.txt) as published by that repository. Lap 11, position and relative height, speed and lap time. No broadcast images or raw feed shipped.

The smoothed 5,789.3 m loop is scaled by 1.00064. The raw satellite width of 7.53–12.25 m looks too narrow across much of the lap. Adding an estimated 1.5 m per side gives 10.53–15.25 m. This is a uniform margin assumption, without a current white-line survey. Relative height comes from the registered car trace, smoothed over 32 m (12.38 m range). The grid is 309 m past timing, the difference between 53 laps and the 306.720 km race distance. The game times a full lap at the grid. Crossfall is unknown and set to zero. The pits, surfaces beyond the lines, kerbs, barriers, activation points, sectors and scenery are hand set or approximated. The oval is a scenic bank above the back straight, outside the racing surface.

## Rebuild from repository root

Use Python with numpy and scipy and the game's existing npm dependencies.

```bash
mkdir -p /tmp/querceto
cd /tmp/querceto
curl -fSLO https://raw.githubusercontent.com/TUMFTM/racetrack-database/e59595d1f3573b30d1ded6a08984935b957688e0/tracks/Monza.csv
curl -fSLO https://raw.githubusercontent.com/bacinger/f1-circuits/fda4a2f74728fa033c81ba8d3b628966a4a095d2/circuits/it-1922.geojson
curl -fSLO https://raw.githubusercontent.com/TracingInsights/2024/e91d4ebe764778e58b5f58ee0bc77c5281814673/Italian%20Grand%20Prix/Qualifying/NOR/11_tel.json
cd -
python3 tools/monza/build.py /tmp/querceto src/track/monza.data.ts
npx tsx tools/monza/line.ts
npx tsx src/ui/gen/make-maps.ts > maps.tmp && mv maps.tmp src/ui/gen/maps.ts
npx tsx tools/monza/drive.ts
```

For parts, run tools/fit.ts and retain only the monza row in src/data/gen/fit.ts to preserve existing tuning. The calendar still uses tools/stills.cjs at-monza.

## Flying lap

Dry time trial, soft tyres, seed 7, difficulty 3, AI DIA, 120 Hz RaceSession. The second flying lap uses both DRS zones. All four wheels stayed within limits, no gravel or airtime. The reference is Norris's qualifying lap. Speed extrema in km/h use the same windows from the grid for both cars, with telemetry positions registered to the nearest road sample. These are different cars and conditions.

| Window (m) | Statistic | Game | F1 |
|---|---|---:|---:|
| 0–550 | Main straight max | 335 | 347 |
| 550–690 | T1–2 min | 72 | 73 |
| 900–1400 | T3 max | 303 | 316 |
| 1400–1750 | Before T4 max | 310 | 325 |
| 1750–1910 | T4–5 min | 117 | 113 |
| 2130–2330 | T6 min | 196 | 207 |
| 2490–2650 | T7 min | 165 | 190 |
| 2700–3540 | Back straight max | 331 | 338 |
| 3540–3890 | T8–10 min | 168 | 194 |
| 3890–4750 | Before T11 max | 313 | 329 |
| 4750–5120 | T11 min | 205 | 215 |
| 5793 | Lap | 1:22.633 | 1:19.327 |

All 20 AI cars passed 760 m on seeds 7, 8, 9 in 26.49, 26.31, 25.13 seconds respectively. Seven, ten and twelve car contact events, no wall events or retirements. Low-tier dev/scenery.html stand-in, lap(200), 256×144 software WebGL, 20 mean / 27 peak calls and 183,344 mean / 197,486 peak triangles. This measures scene complexity only. Laptop frame pacing needs hardware validation.
