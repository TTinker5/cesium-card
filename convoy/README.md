# DC route data packages (demo)

- Convoy, Fort Belvoir to Fort McNair: https://ttinker5.github.io/cesium-card/convoy/
- VIP patient transfer, Fort Belvoir hospital to Walter Reed (notional): https://ttinker5.github.io/cesium-card/convoy/#vip
- Source check, for use before a demo: https://ttinker5.github.io/cesium-card/convoy/check.html (add `#vip`)

Runs from any static site, or by double-clicking `index.html`. No build step and no backend. It needs internet for CesiumJS, imagery and live data.

- **Map settings > Cesium ion token** adds Cesium World Terrain and OSM Buildings. The token stays in that browser's local storage; *Clear key and reload* removes it. It also unlocks the *Google photorealistic 3D* switch, which shows Google's tiles only inside the corridor and never adds them to the download. Without one, the map is flat with USGS imagery.
- **Basemap:** the app reads only the Releasable Basemap Tiles (zoom 13) that the corridor touches, keeps the layers a convoy needs, and clips them to the chosen width. Tiles are read with `Cesium.decodeMVT`, which Cesium does not document, so keep the CesiumJS version pinned.
- **Before a live demo:** build once, choose *Save data for offline demo*, and put the file (`convoy-data.js` or `vip-data.js`) beside `index.html`. That scenario then stops calling the basemap, bridge and place services.

| Data | Source | License |
|---|---|---|
| Routes | Convoy: OSRM and Valhalla (truck profile). VIP: OSRM (car). Retrieved 2026-12-23 | (c) OpenStreetMap contributors, ODbL |
| Roads, rail, water, buildings, military installations | Releasable Basemap Tiles, U.S. Army Geospatial Center | Includes OpenStreetMap and Overture data, ODbL |
| Bridges | National Bridge Inventory, USDOT NTAD | Public domain |
| Fuel | OpenStreetMap through Overpass, or RBT if that fails | (c) OpenStreetMap contributors, ODbL |
| Hospitals, fire and EMS stations (VIP) | USGS National Map structures | Public domain |
| Helipads (VIP) | FAA aviation facilities, USDOT NTAD | Public domain |
| Imagery | USGS The National Map | Public domain |

Hospitals, helipads and stations reach 3 km from the route, beyond the corridor edge. The hospital source does not say which ones take emergencies.

Each scenario is one entry in `window.SCENARIOS` in `index.html`. To change a route, replace its `route` with another GeoJSON LineString and update `legs`, the list of roads by distance that decides whether a bridge is over or under the vehicle.

Not for navigation. Clearances come from bridge records and are matched to the route by distance and road name.
