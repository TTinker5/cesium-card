# DC convoy data package (demo)

Live: https://ttinker5.github.io/cesium-card/convoy/

Runs from any static site, or by double-clicking `index.html`. No build step and no backend. It needs internet for CesiumJS, imagery and live data.

- **Map settings > Cesium ion token** adds Cesium World Terrain and OSM Buildings. The token stays in that browser's local storage; *Clear key and reload* removes it. It also unlocks the *Google photorealistic 3D* switch, which shows Google's tiles only inside the corridor and never adds them to the download. Without one, the map is flat with USGS imagery.
- **Basemap:** the app reads only the Releasable Basemap Tiles (zoom 13) that the corridor touches, keeps the layers a convoy needs, and clips them to the chosen width. Tiles are read with `Cesium.decodeMVT`, which Cesium does not document, so keep the CesiumJS version pinned.
- **Before a live demo:** build once, choose *Save data for offline demo*, and put `convoy-data.js` beside `index.html`. The app then stops calling the basemap, bridge and fuel services.

| Data | Source | License |
|---|---|---|
| Route | OSRM and Valhalla (truck profile), retrieved 2026-12-23 | (c) OpenStreetMap contributors, ODbL |
| Roads, rail, water, buildings, military installations | Releasable Basemap Tiles, U.S. Army Geospatial Center | Includes OpenStreetMap and Overture data, ODbL |
| Bridges | National Bridge Inventory, USDOT NTAD | Public domain |
| Fuel | OpenStreetMap through Overpass, or RBT if that fails | (c) OpenStreetMap contributors, ODbL |
| Imagery | USGS The National Map | Public domain |

To change the route, replace `window.ROUTE` in `index.html` with another GeoJSON LineString, and update `LEGS`, the list of roads by distance that decides whether a bridge is over or under the convoy.

Not for navigation. Clearances come from bridge records and are matched to the route by distance and road name.
