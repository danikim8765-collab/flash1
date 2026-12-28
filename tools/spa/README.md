# Valfagne: the real lap of Spa-Francorchamps out of open data

The circuit `spa` (in the game: VALFAGNE / 발파뉴) is measured, not drawn. `build.py` turns the sources below into `src/track/spa.data.ts`;
`line.ts` drives the game's own car round it until it has found the quickest line (`src/track/spa.line.ts`). What no survey knows (corner spans, kerbs, painted
run-off, sectors, open-wing zones) is set by hand in `src/track/spa.ts`.

## Sources and licences

| What | Source | Licence |
|---|---|---|
| Centre line, track widths | [TUMFTM racetrack-database](https://github.com/TUMFTM/racetrack-database), Technical University of Munich | LGPL-3.0 |
| Position of the lap on the map | [bacinger/f1-circuits](https://github.com/bacinger/f1-circuits) | MIT |
| Height of the ground (laser scan, 0.5 m) | [Relief de la Wallonie, MNT 2021-2022](https://geoportail.wallonie.be/catalogue/a004e570-99d6-4fe5-b83d-49b774409278.html), Service public de Wallonie (SPW), as tiled by [© Mapterhorn](https://mapterhorn.com/attribution) | CC BY 4.0 |
| Hills on the skyline | [Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/) (EU-DEM: produced using Copernicus data and information funded by the European Union; SRTM) | open, with credit |
| Height of the trees | [Global Canopy Height](https://registry.opendata.aws/dataforgood-fb-forests/), Meta and World Resources Institute (Tolan et al. 2024) | CC BY 4.0 |
| Buildings, roads, woods, fences | [Overture Maps](https://overturemaps.org) 2026-12-16.0, made from [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) | ODbL 1.0 |
| Spruce or beech, meadow or gravel | Contains modified Copernicus Sentinel data 2024-2025 | free, with credit |

All of it was changed: cut out, resampled, simplified, rounded and in places corrected. `src/track/spa.data.ts` is a database derived from OpenStreetMap and is therefore offered
under the [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Photographs (Wikimedia Commons) were only looked at while checking the result; none of them is in the game.
Name, boards, advertising and buildings' looks are made up: the game has nothing to do with the real circuit, its owner, or Formula 1, and shows no real logo.

The credits for players are in `public/credits.html`; the circuit card in the menu links to it.

## Making it again

```bash
python3 -m venv venv && venv/bin/pip install numpy scipy shapely duckdb rasterio
venv/bin/python tools/spa/sentinel.py data/s2.npz                       # satellite views, about a minute
venv/bin/python tools/spa/build.py data src/track/spa.data.ts           # everything into one file, about 15 s
npx tsx tools/spa/line.ts 60                                            # the racing line; again after changing widths, kerbs, the car or how hills press it
npx tsx src/ui/gen/make-maps.ts > maps.tmp && mv maps.tmp src/ui/gen/maps.ts
npx tsx tools/hills.ts spa                                              # what the lap does to a car
```

The other files in `data/` are plain cut-outs of the sources above; the head of `build.py` lists their names.
