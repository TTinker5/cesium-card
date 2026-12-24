# Traverse

Ask a question about a place, see how the answer was worked out, change any word, run it again somewhere else.

Live: https://ttinker5.github.io/cesium-card/traverse/ (data status: `sources.html`)

Every analysis is a list of plain sentences. Each sentence is a step, a map layer and a record of the method at once. Purple words are the parameters. Change one and everything after it recalculates in the browser. There is no server.

## Run and change it

    npm install
    npm run build     # bundles src/ into app.js, worker.js and check.js, and stamps index.html
    npm test          # needs Python with rasterio, pyproj, shapely, scipy, networkx, pysheds, and GDAL's command line tools

It's a static site: serve the folder with anything. `?flat` forces the flat map.

| File | What it holds |
|---|---|
| `src/engine.js` | The math: terrain, flood (HAND), visibility, distance, road network. No browser code. |
| `src/ops.js` | Step definitions: the sentence, parameters, method and limits. Add a step here and in `run.js`. |
| `src/sources.js` | The data catalog. Most new datasets need only an entry here. |
| `src/fetchers.js`, `src/imagery.js` | Turn catalog entries into features and pictures. |
| `src/space.js` | Satellite positions and flyovers, rocket paths, launch weather, aurora. `data/orbits.csv` is a small backup for when CelesTrak, which allows one download per list every two hours, says no. |
| `src/hood.js` | "Learn about my neighborhood": crash records and intersection ranking, sea level at a spot, modeled noise, tree cover against Landsat surface temperature. To add a state or city that publishes every crash, add an entry to `FEEDS`. |
| `src/plain.js` | Messy everyday questions ("is my neighborhood safe"), the short limit shown with each neighborhood answer, and what to do with it. |
| `src/parse.js` | Turns everyday requests into steps, on the device. |
| `src/regions.js` | Countries, states, counties, continents and famous places: names, real borders, extents. Tables in `data/` and `counties.csv`, made by `tools/`. |
| `src/ai.js` | Optional: open-ended requests through the visitor's own Claude key. Claude proposes steps; the engine computes. |
| `src/view3d.js`, `src/view2d.js` | The CesiumJS globe, and a flat map for machines without WebGL. |

## How an answer is laid out

Each question's steps share a number (`b`). The newest question leads; older answers fold under "Earlier answers", except in flood scenarios, where everything moves with the slider. Under each answer sits its limit, in one line, always on view. Steps, data and names are under "How this was worked out". Typing a U.S. street address, or tapping My address, runs four checks at once (`ABOUT` in `src/starters.js`); one failing doesn't stop the others.

## Keys

None are needed for the public catalog. Visitors can add their own Cesium ion, ArcGIS or Claude key under More > Accounts and keys. Keys stay in that browser, go only to the host they were saved for, and are never put in links or files. Never commit one here.

## What has been checked

`npm test` compares the engine with reference tools (PROJ, GDAL, SciPy, Shapely, NetworkX, pysheds) and hand-worked cases; the last results are in `tests/results.json`, which the app shows under "Can I trust the numbers?". `node tests/parse.mjs` checks 106 requests, including ones that should be refused and phrases real testers got wrong answers to. There is no automatic test against live data: the services change, so `sources.html` checks them on demand.

## Limits

This is a screening tool. The flood step raises every river by one amount and has no flow, levees, culverts or rain. The surge step fills low ground the sea can reach, without waves, timing or marsh friction. "Cut off" only considers roads and hospitals inside the study area. People are 2020 census residents shared out by building size, homes only where the use is known. It isn't a flood map, an engineering study or an evacuation order. Each step lists its own limits in the app.

Third-party data keeps its own license; the app shows it with each layer. Street data: (c) OpenStreetMap contributors (ODbL), (c) OpenMapTiles, served by OpenFreeMap.

## The opening globe
Day and night are drawn from real sun positions (NASA Blue Marble and Black Marble 2016, no clouds).

The GPS satellites start at their real positions, then time runs 600 times real speed and the sunlight keeps pace. Their orbits are saved in `data/gps.csv` (CelesTrak, December 23, 2026; refresh with `tools/gps.mjs`) and they are drawn far larger than life. The speed is `RATE` in `src/gps.js`.

Set aside, not loaded by the page: a replay of the last shuttle launch and docking, STS-135 (`src/launch.js`, `src/flight.js`, `models/atlantis.glb`, `models/station.glb`, `tools/launchmodels.mjs`). It last ran in the build before this one.

## Browser tests
See `tests/browser/README.md`. They open the app at desktop and phone sizes with every web service faked.
