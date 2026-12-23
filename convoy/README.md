# DC convoy data package (demo)

Live: https://ttinker5.github.io/cesium-card/convoy/

Runs from any static site, or by double-clicking `index.html`. No build step and no backend. It needs internet for CesiumJS, imagery and live data.

- **Map settings > Cesium ion token** adds Cesium World Terrain and OSM Buildings. The token stays in that browser's local storage. Without one, the map is flat with USGS imagery.
- **Map settings > RBT tile URL** swaps in Releasable Basemap Tiles. `.png` replaces the imagery; `.pbf` loads through CesiumJS `MVTDataProvider`, which Cesium marks experimental.
- **Before a live demo:** build once, choose *Save data for offline demo*, and put `convoy-data.js` beside `index.html`. The app then stops calling the road, bridge and fuel services.

| Data | Source | License |
|---|---|---|
| Route | OSRM demo server, retrieved 2026-12-23 | (c) OpenStreetMap contributors, ODbL |
| Roads | Census TIGERweb | Public domain |
| Bridges | National Bridge Inventory, USDOT NTAD | Public domain |
| Fuel | OpenStreetMap through Overpass | (c) OpenStreetMap contributors, ODbL |
| Imagery | USGS The National Map | Public domain |

To change the route, replace `window.ROUTE` in `index.html` with another GeoJSON LineString, and update the `MAIN` road-name pattern that decides whether a bridge is over or under the convoy.

Not for navigation. Clearances come from bridge records and are matched to the route by distance and road name.
