# DC route data packages (demo)

- Convoy, Fort Belvoir to Fort McNair: https://ttinker5.github.io/cesium-card/convoy/
- VIP patient transfer, Fort Belvoir hospital to Walter Reed (notional): https://ttinker5.github.io/cesium-card/convoy/#vip
- Army Ten-Miler course: https://ttinker5.github.io/cesium-card/convoy/#tenmiler
- Source check, for use before a demo: https://ttinker5.github.io/cesium-card/convoy/check.html (add `#vip` or `#tenmiler`)

Runs from any static site, or by double-clicking `index.html`. No build step and no backend. It needs internet for CesiumJS, imagery and live data.

- **Cesium ion:** the page includes a public, read-only token limited to `https://ttinker5.github.io` and to Cesium World Terrain, OSM Buildings and Google Photorealistic 3D Tiles. Google's tiles show only inside the corridor and are never in the download. If ion does not answer, the map is flat with USGS imagery. Copies opened from a computer cannot use the token. To rotate it, create a new token, replace `ION` in `index.html` and `check.html`, publish with a new `version.txt`, then delete the old token.
- **Links always open the latest build.** Any `?v=` tag is ignored. On load the page compares itself with `version.txt` and refreshes once if the browser had an older copy, so publish `version.txt` with every new `index.html`.
- **Play the route in 3D** follows a point along the route from a low camera, with pause, speed and a position slider. Drag to look around, scroll or pinch to move closer. Without ion it raises the RBT building footprints near the point; those with no height on record are drawn 6 m tall. With ion it uses Cesium OSM Buildings or Google 3D.
- **Army raster map** shows one of the six RBT raster styles instead of the USGS imagery (or labels over it). Vector layers start hidden and each can be drawn on top. It turns off while Google 3D is on and is never in the download.
- **Basemap:** the app reads only the Releasable Basemap Tiles (zoom 13) that the corridor touches, keeps the layers a convoy needs, and clips them to the chosen width. Tiles are read with `Cesium.decodeMVT`, which Cesium does not document, so keep the CesiumJS version pinned.
- **Before a live demo:** build once, choose *Save data for offline demo*, and put the file (`convoy-data.js`, `vip-data.js` or `tenmiler-data.js`) beside `index.html`. That scenario then stops calling the basemap, bridge and place services.

| Data | Source | License |
|---|---|---|
| Routes | Convoy: OSRM and Valhalla (truck profile). VIP: OSRM (car). Ten-Miler: the published course traced on OpenStreetMap data with OSRM. Retrieved 2026-12-23 | (c) OpenStreetMap contributors, ODbL |
| Roads, rail, water, buildings, military installations | Releasable Basemap Tiles, U.S. Army Geospatial Center | Includes OpenStreetMap and Overture data, ODbL |
| Bridges | National Bridge Inventory, USDOT NTAD | Public domain |
| Fuel | OpenStreetMap through Overpass, or RBT if that fails | (c) OpenStreetMap contributors, ODbL |
| Water and first aid (Ten-Miler) | Read off the Army Ten-Miler course map, 2022 edition; approximate | Facts only |
| Hospitals, fire and EMS stations (VIP, Ten-Miler) | USGS National Map structures | Public domain |
| Helipads (VIP) | FAA aviation facilities, USDOT NTAD | Public domain |
| Imagery | USGS The National Map | Public domain |

The Ten-Miler line is not the certified course. Its start and finish are approximate, placed so the line measures 10 miles, and mile markers are measured along it.

Hospitals, helipads and stations reach 3 km from the route, beyond the corridor edge. The hospital source does not say which ones take emergencies.

Each scenario is one entry in `window.SCENARIOS` in `index.html`. To change a route, replace its `route` with another GeoJSON LineString and update `legs`, the list of roads by distance that decides whether a bridge is over or under the vehicle.

Not for navigation. Clearances come from bridge records and are matched to the route by distance and road name.
